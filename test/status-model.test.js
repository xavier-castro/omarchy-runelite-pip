const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const status = vm.createContext({});
const source = fs.readFileSync(`${__dirname}/../StatusModel.js`, 'utf8');
vm.runInContext(source.replace(/^\.pragma library\s*$/m, ''), status);

const now = Date.parse('2026-12-09T22:00:00Z');
const minute = 60_000;
const after = (minutes) => new Date(now + minutes * minute).toISOString();
const patch = (name, state, readyAt) => ({ patch: name, type: 'herb', state, readyAt });
const snapshot = (farming) => status.parseSnapshot(JSON.stringify({
  schemaVersion: 2,
  lastUpdated: '2026-12-09T22:00:00.123456789Z',
  vitals: { currentHitpoints: 105, maxHitpoints: 99, currentPrayer: 0, maxPrayer: 77 },
  timers: { farming },
}));

test('the last selected herb patch determines the countdown', () => {
  const data = snapshot([
    patch('Catherby herb', 'GROWING', after(12)),
    patch('Ardougne herb', 'GROWING', after(24)),
    patch('Falador herb', 'GROWING', after(31)),
  ]);
  const route = ['Catherby herb', 'Ardougne herb'];
  assert.equal(status.summarizeRoute(data.herbs, route, now).eta, 24 * minute);
  assert.equal(status.summarizeRoute(data.herbs, route, now + 13 * minute).rows[0].state, 'ready');
  const complete = status.summarizeRoute(data.herbs, route, now + 24 * minute);
  assert.equal(complete.eta, 0);
  assert.equal(complete.needsCheck, false);
});

test('missing and unhealthy patches prevent the route from being called ready', () => {
  const data = snapshot([
    patch('Ready', 'HARVESTABLE'),
    patch('Empty', 'EMPTY'),
    patch('Dead', 'DEAD'),
    patch('Diseased', 'DISEASED'),
    patch('No timestamp', 'GROWING'),
    { ...patch('Fruit tree', 'HARVESTABLE'), type: 'fruit tree' },
  ]);
  const route = status.summarizeRoute(data.herbs, ['Ready', 'Empty', 'Dead', 'Missing', 'Diseased', 'No timestamp', 'Fruit tree'], now);
  assert.equal(route.needsCheck, true);
  assert.deepEqual(Array.from(route.rows, (row) => row.state), [
    'ready', 'empty', 'dead', 'unknown', 'diseased', 'unknown', 'unknown',
  ]);
});

test('expired vitals can disappear while herb patches keep counting down', () => {
  const data = snapshot([patch('Catherby herb', 'GROWING', after(25))]);
  assert.equal(data.hp.current, 105);
  assert.equal(data.prayer.current, 0);
  assert.equal(status.vitalsAreFresh(data, now - minute), false);
  assert.equal(status.vitalsAreFresh(data, now + minute), true);
  assert.equal(status.vitalsAreFresh(data, data.updatedAt + 90_000), false);
  assert.equal(status.summarizeRoute(data.herbs, ['Catherby herb'], now + 2 * minute).eta, 23 * minute);
});

test('the bar accepts a local JSON path and ignores invalid snapshots', () => {
  const settings = status.normalizeSettings({
    snapshotPath: '/home/player/.runelite/a player.json',
    herbPatches: ['Catherby herb', 'Catherby herb', '', 42],
  });
  assert.equal(settings.snapshotPath, '/home/player/.runelite/a player.json');
  assert.deepEqual(Array.from(settings.herbPatches), ['Catherby herb']);
  assert.equal(status.normalizeSettings({ snapshotPath: 'https://example.com/player.json' }).snapshotPath, '');
  assert.equal(status.normalizeSettings(undefined).herbPatches.length, 0);
  assert.equal(status.parseSnapshot('{"schemaVersion":1}'), null);
  assert.equal(status.parseSnapshot('{'), null);
});

test('a game tick can report boosted HP and zero Prayer', () => {
  const data = {
    ok: true, loggedIn: true, tickTs: now - 250,
    hp: 105, hpMax: 99, prayer: 0, prayerMax: 77,
  };
  const vitals = status.parseLiveVitals(JSON.stringify(data), now);
  assert.equal(vitals.hp.current, 105);
  assert.equal(vitals.hp.maximum, 99);
  assert.equal(vitals.prayer.current, 0);
});

test('live vitals clear on logout, an old tick, or invalid numbers', () => {
  const data = {
    ok: true, loggedIn: true, tickTs: now,
    hp: 99, hpMax: 99, prayer: 65, prayerMax: 77,
  };
  for (const changes of [
    { loggedIn: false }, { tickTs: now - 5001 }, { tickTs: now + 1 },
    { hp: -1 }, { prayerMax: 0 }, { prayer: '65' }, { ok: false },
  ]) {
    assert.equal(status.parseLiveVitals(JSON.stringify({ ...data, ...changes }), now), null);
  }
  assert.equal(status.parseLiveVitals('{', now), null);
});

test('the live endpoint accepts only a numeric TCP port and is off by default', () => {
  assert.equal(status.normalizeSettings({ liveVitalsPort: 5030 }).liveVitalsPort, 5030);
  for (const port of [undefined, '5030', 0, 65536, 5030.5]) {
    assert.equal(status.normalizeSettings({ liveVitalsPort: port }).liveVitalsPort, 0);
  }
});

test('HP color changes exactly at 50 and 28 current points', () => {
  assert.equal(status.healthTone({ current: 50, maximum: 99 }), 'green');
  assert.equal(status.healthTone({ current: 49, maximum: 99 }), 'yellow');
  assert.equal(status.healthTone({ current: 28, maximum: 28 }), 'yellow');
  assert.equal(status.healthTone({ current: 27, maximum: 28 }), 'red');
  assert.equal(status.healthTone({ current: 0, maximum: 28 }), 'red');
  assert.equal(status.healthTone(null), '');
});

test('a route is ready only when every location is ready', () => {
  const data = snapshot([
    patch('First', 'HARVESTABLE'),
    patch('Last', 'GROWING', after(5)),
  ]);
  const route = ['First', 'Last'];
  assert.equal(status.routeReady(status.summarizeRoute(data.herbs, route, now)), false);
  assert.equal(status.routeReady(status.summarizeRoute(data.herbs, route, now + 5 * minute)), true);
  assert.equal(status.routeReady(status.summarizeRoute(data.herbs, [...route, 'Missing'], now + 5 * minute)), false);
  assert.equal(status.routeReady(status.summarizeRoute(null, route, now)), false);
  assert.equal(status.routeReady(status.summarizeRoute(data.herbs, [], now)), false);
});

test('timers highlight only when every location is ready in less than five minutes', () => {
  const data = snapshot([
    patch('First', 'HARVESTABLE'),
    patch('Last', 'GROWING', after(5)),
  ]);
  const route = ['First', 'Last'];
  assert.equal(status.timerHighlighted(status.summarizeRoute(data.herbs, route, now)), false);
  assert.equal(status.timerHighlighted(status.summarizeRoute(data.herbs, route, now + 1)), true);
  assert.equal(status.timerHighlighted(status.summarizeRoute(data.herbs, route, now + 5 * minute)), true);
  assert.equal(status.timerHighlighted(status.summarizeRoute(data.herbs, [...route, 'Missing'], now)), false);
  assert.equal(status.timerHighlighted(status.summarizeRoute(data.herbs, [], now)), false);
});

test('unrelated snapshot timers cannot change herb readiness', () => {
  const data = status.parseSnapshot(JSON.stringify({
    schemaVersion: 2, lastUpdated: after(0),
    timers: { farming: [patch('First', 'HARVESTABLE')], birdhouses: [{ state: 'EMPTY' }] },
  }));
  assert.equal(status.routeReady(status.summarizeRoute(data.herbs, ['First'], now)), true);
});

test('saved settings restore the full configuration after bar settings disappear', () => {
  const original = { snapshotPath: '/home/player/snapshot.json', liveVitalsPort: 5030,
    herbPatches: ['Ardougne herb', 'Catherby herb'], dailies: ['battlestaves', 'herbBoxes'] };
  const saved = status.parseSavedSettings(JSON.stringify({ schemaVersion: 1, settings: original }));
  assert.deepEqual(JSON.parse(JSON.stringify(status.resolveSettings({}, saved))), original);
  assert.equal(status.resolveSettings({ liveVitalsPort: 5040 }, saved).snapshotPath, original.snapshotPath);
  assert.equal(status.resolveSettings({ liveVitalsPort: 5040 }, saved).liveVitalsPort, 5040);
});

test('explicit empty settings and disabled live vitals override the saved configuration', () => {
  const saved = { snapshotPath: '/home/player/snapshot.json', liveVitalsPort: 5030, herbPatches: ['A'],
    dailies: ['herbBoxes'] };
  const resolved = status.resolveSettings({ snapshotPath: '', liveVitalsPort: 0, herbPatches: [], dailies: [] }, saved);
  assert.equal(resolved.snapshotPath, '');
  assert.equal(resolved.liveVitalsPort, 0);
  assert.equal(resolved.herbPatches.length, 0);
  assert.equal(resolved.dailies.length, 0);
});

test('invalid saved settings cannot bypass validation', () => {
  for (const text of ['{', '{}', '{"schemaVersion":2}', 'x'.repeat(16385)]) {
    assert.equal(status.parseSavedSettings(text), null);
  }
  const saved = status.parseSavedSettings(JSON.stringify({ schemaVersion: 1,
    settings: { snapshotPath: 'https://example.com/data.json', liveVitalsPort: 70000, herbPatches: [42], dailies: ['<b>sand</b>'] } }));
  assert.equal(saved.snapshotPath, '');
  assert.equal(saved.dailies.length, 0);
  assert.equal(saved.liveVitalsPort, 0);
  assert.equal(saved.herbPatches.length, 0);
});

const second = 1000;
const points = (current, maximum) => ({ current, maximum });
const export2 = (fields, lastUpdated = after(0)) => status.parseSnapshot(JSON.stringify({
  schemaVersion: 2, lastUpdated, vitals: { currentHitpoints: 1, maxHitpoints: 99, currentPrayer: 74, maxPrayer: 74 },
  ...fields,
}));
const nmzExport = (inventory) => export2({
  location: { instanced: true, regionId: 9033, plane: 0, x: 2272, y: 4680 }, inventory,
});
const liveUpdate = (changes) => ({
  version: 1, tickTs: now - 200, combat: false, idleMs: 0, logoutMs: 300 * second,
  nmz: false, absorption: null, doses: null, surgeAt: null, ...changes,
});
const live = (changes) => status.parseLiveContext(JSON.stringify(liveUpdate(changes)), now);
const pill = (input) => {
  const state = status.pillState({ now, running: true, route: status.summarizeRoute(null, [], now), ...input });
  return { ...state, shown: Array.from(state.readings, (r) => `${r.kind}:${r.value}`) };
};

test('the snapshot marks Nightmare Zone by its instanced template region', () => {
  assert.equal(nmzExport([]).nmz, true);
  assert.equal(export2({ location: { instanced: false, regionId: 9033 } }).nmz, false);
  assert.equal(export2({ location: { instanced: true, regionId: 9034 } }).nmz, false);
  assert.equal(export2({}).nmz, null);
});

test('absorption doses add up across potions and an export without inventory stays unknown', () => {
  const inventory = [
    { name: 'Absorption (4)', quantity: 1 }, { name: 'Absorption (1)', quantity: 1 },
    { name: 'Absorption (3)', quantity: 1 }, { name: 'Super ranging (4)', quantity: 1 }, { name: null },
  ];
  assert.equal(nmzExport(inventory).doses, 8);
  assert.equal(nmzExport([{ name: 'Overload (4)', quantity: 1 }]).doses, 0);
  assert.equal(export2({}).doses, null);
});

test('the live context path needs a numeric RuneLite pid', () => {
  assert.equal(status.livePath('/run/user/1000', 4242), '/run/user/1000/runelite-pip-4242.json');
  assert.equal(status.livePath('/run/user/1000/', 4242), '/run/user/1000/runelite-pip-4242.json');
  for (const [dir, pid] of [['/run/user/1000', 0], ['/run/user/1000', '4242'], ['/run/user/1000', 1.5], ['', 4242], ['run', 4242]])
    assert.equal(status.livePath(dir, pid), '');
});

test('a live context update is used only while fresh and valid in every field', () => {
  assert.equal(live({}).logoutMs, 300 * second);
  assert.equal(live({ logoutMs: null, combat: true }).logoutMs, null);
  for (const changes of [
    { version: 2 }, { tickTs: now - 5001 }, { tickTs: now + 1 }, { combat: 'true' }, { idleMs: -1 },
    { idleMs: 1.5 }, { absorption: 1001 }, { doses: 113 }, { surgeAt: 'now' }, { logoutMs: undefined },
    { idleSince: -1 }, { idleSince: 'now' }, { active: 'true' }, { active: 1 }, { active: null },
  ]) assert.equal(live(changes), null, JSON.stringify(changes));
  assert.equal(live({}).idleSince, null);
  assert.equal(live({ idleSince: null }).idleSince, null);
  assert.equal(live({ idleSince: now - minute }).idleSince, now - minute);
  assert.equal(live({}).active, false);
  assert.equal(live({ active: false }).active, false);
  assert.equal(live({ active: true }).active, true);
  assert.equal(status.parseLiveContext('{', now), null);
});

test('live prayer state is kept only when the feed reports it', () => {
  const data = { ok: true, loggedIn: true, tickTs: now, hp: 99, hpMax: 99, prayer: 65, prayerMax: 77 };
  assert.equal(status.parseLiveVitals(JSON.stringify({ ...data, praying: true }), now).praying, true);
  assert.equal(status.parseLiveVitals(JSON.stringify(data), now).praying, null);
});

test('without a companion, NMZ shows absorption doses and keeps 1 HP quiet', () => {
  const state = pill({ snapshot: nmzExport([{ name: 'Absorption (4)' }, { name: 'Absorption (2)' }]),
    vitals: { hp: points(1, 99), prayer: points(74, 74), praying: false } });
  assert.deepEqual(state.shown, ['doses:6']);
  assert.equal(state.tone, '');
});

test('a low absorption notice outranks a Power surge and shows only the threshold', () => {
  const state = pill({ snapshot: nmzExport([{ name: 'Absorption (4)' }]),
    notices: { absorption: now - 10 * second, threshold: 50, surge: now - 5 * second } });
  assert.deepEqual(state.shown, ['absorption:<50', 'surge:']);
  assert.equal(state.tone, 'danger');
});

test('a Power surge drop shows briefly, then gives way', () => {
  const snapshot = nmzExport([{ name: 'Absorption (4)' }]);
  assert.deepEqual(pill({ snapshot, notices: { surge: now - 29 * second } }).shown, ['surge:', 'doses:4']);
  assert.equal(pill({ snapshot, notices: { surge: now - 29 * second } }).tone, 'hot');
  assert.deepEqual(pill({ snapshot, notices: { surge: now - 30 * second } }).shown, ['doses:4']);
});

test('live absorption replaces the notice and turns low below the named threshold', () => {
  const notices = { absorption: now - minute, threshold: 50 };
  assert.deepEqual(pill({ notices, live: live({ nmz: true, combat: true, absorption: 842, doses: 3, logoutMs: null }) }).shown,
    ['absorption:842', 'doses:3']);
  const low = pill({ notices, live: live({ nmz: true, combat: true, absorption: 42, doses: 3, logoutMs: null, surgeAt: now - second }) });
  assert.deepEqual(low.shown, ['absorption:42', 'surge:']);
  assert.equal(low.tone, 'danger');
});

test('combat always shows HP and Prayer, falling back to HP loss or active prayer', () => {
  const vitals = { hp: points(72, 99), prayer: points(34, 74), praying: true };
  assert.deepEqual(pill({ vitals }).shown, ['hp:72', 'prayer:34']);
  assert.equal(pill({ vitals }).tone, 'combat');
  assert.deepEqual(pill({ vitals: { ...vitals, hp: points(99, 99) } }).shown, ['hp:99', 'prayer:34']);
  assert.deepEqual(pill({ vitals: { ...vitals, praying: false } }).shown, ['hp:72', 'prayer:34']);
  assert.equal(pill({ vitals: { ...vitals, hp: points(20, 99) } }).tone, 'danger');
  assert.deepEqual(pill({ vitals: { hp: points(99, 99), prayer: points(74, 74), praying: false } }).shown, []);
  assert.deepEqual(pill({ vitals, live: live({ combat: false }) }).shown, []);
});

test('live combat turns the pill red and keeps prayer visible while it is off', () => {
  const state = pill({ live: live({ combat: true, logoutMs: null, hp: 72, hpMax: 99, prayer: 0, prayerMax: 74 }) });
  assert.deepEqual(state.shown, ['hp:72', 'prayer:0']);
  assert.equal(state.tone, 'combat');
  const low = pill({ live: live({ combat: true, logoutMs: null, hp: 12, hpMax: 99, prayer: 30, prayerMax: 74 }) });
  assert.equal(low.tone, 'danger');
});

test('an idle notice shows the time since it alone, and the logout warning takes over', () => {
  const vitals = { hp: points(72, 99), prayer: points(74, 74), praying: false };
  const idle = pill({ vitals, notices: { idle: now - 134 * second } });
  assert.deepEqual(idle.shown, ['idle:2:14']);
  assert.equal(idle.tone, 'idle');
  assert.equal(idle.readings[0].progress, 134 / 300);
  const logout = pill({ notices: { idle: now - 280 * second, logout: now - 5 * second } });
  assert.deepEqual(logout.shown, ['logout:0:15']);
  assert.equal(logout.tone, 'danger');
  assert.deepEqual(pill({ notices: { logout: now - 20 * second } }).shown, []);
});

test('standing around without prior activity stays quiet until the logout countdown', () => {
  const standing = pill({ live: live({ idleMs: 134 * second, logoutMs: 166 * second }) });
  assert.deepEqual(standing.shown, []);
  assert.equal(standing.tone, 'quiet');
  assert.equal(standing.details.idleMs, 134 * second + 200);
  const logout = pill({ live: live({ idleMs: 255 * second, logoutMs: 45 * second }) });
  assert.deepEqual(logout.shown, ['logout:0:45']);
  assert.equal(logout.tone, 'danger');
});

test('the companion marks idle once activity stops, counting from when it stopped', () => {
  const state = pill({ live: live({ idleMs: 134 * second, logoutMs: 166 * second, idleSince: now - 74 * second }) });
  assert.deepEqual(state.shown, ['idle:1:14']);
  assert.equal(state.tone, 'idle');
  assert.equal(state.details.idleMs, 74 * second);
  assert.ok(Math.abs(state.readings[0].progress - 134.2 / 300) < 1e-9);
  assert.equal(pill({ live: live({ combat: true, logoutMs: null, idleSince: now - second }) }).tone, 'combat');
});

test('idle after activity outranks a Power surge and herb reminders in the pill color', () => {
  const route = status.summarizeRoute({ A: { state: 'HARVESTABLE', readyAt: null } }, ['A'], now);
  const herbs = pill({ route, notices: { idle: now - minute } });
  assert.deepEqual(herbs.shown, ['idle:1:00']);
  assert.equal(herbs.tone, 'idle');
  const surge = pill({ live: live({ nmz: true, absorption: 600, surgeAt: now - second, idleSince: now - 10 * second }) });
  assert.deepEqual(surge.shown, ['surge:', 'absorption:600']);
  assert.equal(surge.tone, 'idle');
});

test('live idle time counts from the tick and the countdown appears in the last minute', () => {
  const logout = pill({ live: live({ idleMs: 255 * second, logoutMs: 45 * second }) });
  assert.deepEqual(logout.shown, ['logout:0:45']);
  assert.ok(Math.abs(logout.readings[0].progress - 44.8 / 60) < 1e-9);
  assert.deepEqual(pill({ live: live({ idleMs: 255 * second, logoutMs: null, combat: true }) }).shown, []);
});

test('stale live context and a closed client clear game readings but keep herbs', () => {
  const data = snapshot([patch('Catherby herb', 'HARVESTABLE')]);
  const route = status.summarizeRoute(data.herbs, ['Catherby herb'], now);
  const old = { ...live({ combat: true, absorption: 10, nmz: true, logoutMs: null }), tickTs: now - 5001 };
  assert.deepEqual(pill({ route, live: old }).shown, ['herbs:']);
  assert.deepEqual(pill({ route, running: false, notices: { idle: now - minute },
    vitals: { hp: points(10, 99), prayer: points(1, 74) } }).shown, ['herbs:']);
});

test('when quiet, ready herbs and a new best trade fill the pill, else no reading shows', () => {
  const dailies = { herbBoxes: { unlocked: true, claimed: false, claimedCount: 0, max: 15 } };
  const data = { ...export2({ dailies }), herbs: snapshot([patch('A', 'GROWING', after(4))]).herbs };
  const route = status.summarizeRoute(data.herbs, ['A'], now);
  assert.deepEqual(pill({ snapshot: data, route }).shown, ['herbs:4m']);
  assert.equal(pill({ snapshot: data, route }).details.dailies, null);
  assert.deepEqual(pill({ snapshot: data, route, market: { total: 145800, at: now - second } }).shown,
    ['herbs:4m', 'market:146k']);
  assert.deepEqual(pill({ snapshot: data, market: { total: 145800, at: now - 30 * second } }).shown, []);
  const quiet = pill({ snapshot: export2({}) });
  assert.deepEqual(quiet.shown, []);
  assert.equal(quiet.tone, 'quiet');
});

test('the companion carries combat vitals without Custom Stat Layout', () => {
  const data = { combat: true, hp: 72, hpMax: 99, prayer: 34, prayerMax: 74 };
  const sample = live(data);
  assert.equal(sample.vitals.hp.current, 72);
  assert.equal(sample.vitals.prayer.maximum, 74);
  assert.deepEqual(pill({ live: sample, vitals: { hp: points(1, 99) } }).shown, ['hp:72', 'prayer:34']);
  assert.equal(live({ ...data, hp: '72' }), null);
  assert.equal(live({ ...data, prayer: undefined }), null);
});

test('ready reminders stay out of combat and NMZ even when one slot is free', () => {
  const route = status.summarizeRoute({ A: { state: 'ready' } }, ['A'], now);
  const snapshot = nmzExport([{ name: 'Absorption (4)' }]);
  const vitals = { hp: points(1, 99), prayer: points(74, 74) };
  assert.deepEqual(pill({ snapshot, route, vitals }).shown, ['doses:4']);
  assert.deepEqual(pill({ route, vitals: { ...vitals, praying: false } }).shown, ['hp:1', 'prayer:74']);
  assert.deepEqual(pill({ route, snapshot, notices: { idle: now - minute } }).shown, ['idle:1:00']);
});

test('idle progress follows the client timeout and a new NMZ alert beats idle', () => {
  const state = pill({ live: live({ idleMs: 120000, logoutMs: 1080000, idleSince: now - minute }) });
  assert.ok(Math.abs(state.readings[0].progress - 120200 / 1200000) < 1e-9);
  const notices = { idle: now - minute, surge: now - second };
  assert.deepEqual(pill({ snapshot: nmzExport([{ name: 'Absorption (3)' }]), notices }).shown, ['surge:', 'doses:3']);
});

test('a new Power surge notice beats an older location until the next export', () => {
  const snapshot = export2({ location: { instanced: false } }, after(-1));
  const notices = { surge: now - second };
  assert.deepEqual(pill({ snapshot, notices }).shown, ['surge:']);
  assert.deepEqual(pill({ snapshot: { ...snapshot, updatedAt: now }, notices }).shown, []);
  assert.deepEqual(pill({ snapshot, notices, live: live({ nmz: false }) }).shown, []);
});

test('an unavailable live inventory does not borrow doses from an old snapshot', () => {
  const snapshot = nmzExport([{ name: 'Absorption (4)' }]);
  const state = pill({ snapshot, live: live({ nmz: true, absorption: 670 }) });
  assert.deepEqual(state.shown, ['absorption:670']);
});

test('tracked dailies keep only known keys once each, in the configured order', () => {
  const keys = (dailies) => Array.from(status.normalizeSettings({ dailies }).dailies);
  assert.deepEqual(keys(['battlestaves', 'herbBoxes', 'battlestaves']), ['battlestaves', 'herbBoxes']);
  const junk = Array.from({ length: 40 }, (_, i) => `junk${i}`);
  assert.deepEqual(keys([...junk, 42, null, '<b>sand</b>', 'Sand', ' sand', 'sand']), ['sand']);
  assert.deepEqual(keys('herbBoxes'), []);
  assert.deepEqual(keys(undefined), []);
  assert.deepEqual(keys([...status.DAILIES].reverse()), [...status.DAILIES].reverse());
});

test('omitted dailies restore from saved settings and an explicit empty list clears them', () => {
  const saved = { dailies: ['herbBoxes', 'battlestaves'] };
  assert.deepEqual(Array.from(status.resolveSettings({ snapshotPath: '' }, saved).dailies), ['herbBoxes', 'battlestaves']);
  assert.deepEqual(Array.from(status.resolveSettings({ dailies: [] }, saved).dailies), []);
  assert.deepEqual(Array.from(status.resolveSettings({ dailies: ['sand'] }, saved).dailies), ['sand']);
});

const allDailies = {
  herbBoxes: { unlocked: true, claimed: false, claimedCount: 5, max: 15 },
  battlestaves: { unlocked: true, claimed: false },
  pureEssence: { unlocked: true, claimed: false },
  sand: { unlocked: true, claimed: false, claimedCount: 0, max: 84 },
  bonemeal: { unlocked: false, claimed: false },
};
const dailyKeys = (result) => Array.from(result.list, (d) => `${d.key}:${d.left}`);

test('daily status is off until dailies are tracked', () => {
  const data = export2({ dailies: allDailies });
  assert.equal(status.dailyStatus(data, [], now), null);
  assert.equal(status.dailyStatus(data, undefined, now), null);
  assert.equal(status.dailyStatus(export2({}), ['herbBoxes'], now), null);
});

test('daily status lists only tracked dailies left to claim, in the configured order', () => {
  const result = status.dailyStatus(export2({ dailies: allDailies }), ['battlestaves', 'herbBoxes', 'bonemeal'], now);
  assert.deepEqual(dailyKeys(result), ['battlestaves:null', 'herbBoxes:10']);
  assert.equal(result.stale, false);
  assert.equal(result.resetIn, 2 * 60 * minute);
  const claimed = export2({ dailies: { ...allDailies,
    herbBoxes: { unlocked: true, claimed: false, claimedCount: 15, max: 15 },
    battlestaves: { unlocked: true, claimed: true } } });
  assert.deepEqual(dailyKeys(status.dailyStatus(claimed, ['herbBoxes', 'battlestaves'], now)), []);
});

test('after 00:00 UTC an older export counts tracked dailies as available again', () => {
  const claimed = { herbBoxes: { unlocked: true, claimed: true, claimedCount: 15, max: 15 },
    battlestaves: { unlocked: true, claimed: true }, sand: { unlocked: true, claimed: true } };
  const later = now + 3 * 60 * minute;
  const result = status.dailyStatus(export2({ dailies: claimed }), ['herbBoxes', 'battlestaves'], later);
  assert.equal(result.stale, true);
  assert.deepEqual(dailyKeys(result), ['herbBoxes:15', 'battlestaves:null']);
});

test('the pill counts tracked dailies only while quiet and something is left to claim', () => {
  const data = export2({ dailies: allDailies });
  assert.deepEqual(pill({ snapshot: data, dailies: ['herbBoxes', 'battlestaves'] }).shown, ['dailies:2']);
  assert.deepEqual(pill({ snapshot: data, dailies: [] }).shown, []);
  assert.deepEqual(pill({ snapshot: data }).shown, []);
  const claimed = export2({ dailies: { ...allDailies, battlestaves: { unlocked: true, claimed: true } } });
  assert.deepEqual(pill({ snapshot: claimed, dailies: ['battlestaves'] }).shown, []);
  const combat = { hp: points(50, 99), prayer: points(74, 74) };
  assert.deepEqual(pill({ snapshot: data, dailies: ['herbBoxes'], vitals: combat }).shown, ['hp:50', 'prayer:74']);
  const nmz = { ...nmzExport([{ name: 'Absorption (4)' }]), dailies: data.dailies };
  assert.deepEqual(pill({ snapshot: nmz, dailies: ['herbBoxes'] }).shown, ['doses:4']);
});

test('the account is offline while RuneLite is closed or logged out, whatever the feeds say', () => {
  const closed = pill({ running: false, live: live({ active: true, combat: true, logoutMs: null }),
    notices: { idle: now - minute }, vitals: { hp: points(10, 99), prayer: points(1, 74), praying: true } });
  assert.equal(closed.account, 'offline');
});

test('logging in alone, an older companion, or a stale live update never confirms activity', () => {
  assert.equal(pill({}).account, 'online');
  assert.equal(pill({ live: live({}) }).account, 'online');
  assert.equal(pill({ live: live({ active: false, idleSince: null }) }).account, 'online');
  assert.equal(pill({ live: { ...live({ active: true }), tickTs: now - 5001 } }).account, 'online');
  assert.equal(pill({ vitals: { hp: points(99, 99), prayer: points(74, 74), praying: false } }).account, 'online');
});

test('fresh live activity shows the account as active', () => {
  const state = pill({ live: live({ active: true }) });
  assert.equal(state.account, 'active');
  assert.deepEqual(state.shown, []);
  assert.equal(state.tone, 'quiet');
});

test('confirmed farming replaces idle time without adding a bar reading or hiding alerts', () => {
  const translations = JSON.parse(fs.readFileSync(`${__dirname}/../i18n/en.json`, 'utf8'));
  for (const activity of ['plantSeeds', 'potSeeds', 'waterSeedlings', 'plantSaplings', 'rake',
    'compost', 'harvest', 'fillPots', 'curePlants', 'waterPlants']) {
    const state = pill({ live: live({ active: true, activity }), notices: { idle: now - minute } });
    assert.equal(state.account, 'active');
    assert.equal(state.details.activity, activity);
    assert.ok(translations['activity.' + activity]);
    assert.equal(state.details.idleMs, null);
    assert.deepEqual(state.shown, []);
  }
  const alert = pill({ live: live({ active: true, activity: 'potSeeds', logoutMs: 30000 }) });
  assert.deepEqual(alert.shown, ['logout:0:30']);
  assert.equal(alert.tone, 'danger');
});

test('only a fresh active companion outside combat can name a known action', () => {
  const sample = { active: true, activity: 'plantSaplings' };
  for (const activity of [undefined, null, 'unknown', 'constructor', ['plantSeeds'], '<b>plantSeeds</b>', 42]) {
    const state = pill({ live: live({ active: true, activity }) });
    assert.equal(state.account, 'active');
    assert.equal(state.details.activity, null);
    assert.equal(state.details.idleMs, null);
  }
  for (const input of [
    { running: false, live: live(sample) },
    { live: { ...live(sample), tickTs: now - 5001 } },
    { live: live({ activity: sample.activity }) },
    { live: live({ ...sample, active: false, idleSince: now - minute }) },
    { live: live({ ...sample, combat: true, logoutMs: null }) },
  ]) assert.equal(pill(input).details.activity, null);
});

test('idle and combat follow the existing rules, and combat outranks activity', () => {
  assert.equal(pill({ notices: { idle: now - minute } }).account, 'idle');
  assert.equal(pill({ live: live({ idleSince: now - 10 * second }) }).account, 'idle');
  assert.equal(pill({ live: live({ combat: true, active: true, logoutMs: null }) }).account, 'combat');
  assert.equal(pill({ vitals: { hp: points(72, 99), prayer: points(34, 74), praying: true } }).account, 'combat');
  assert.equal(pill({ vitals: { hp: points(72, 99), prayer: points(34, 74), praying: true },
    notices: { idle: now - minute } }).account, 'idle');
});

test('fresh live activity overrides a latched idle notice in the readings, color and account', () => {
  const route = status.summarizeRoute({ A: { state: 'HARVESTABLE', readyAt: null } }, ['A'], now);
  const notices = { idle: now - minute };
  const acting = pill({ route, notices, live: live({ active: true }) });
  assert.deepEqual(acting.shown, ['herbs:']);
  assert.equal(acting.tone, '');
  assert.equal(acting.account, 'active');
  const stale = pill({ route, notices, live: { ...live({ active: true }), tickTs: now - 5001 } });
  assert.deepEqual(stale.shown, ['idle:1:00']);
  assert.equal(stale.account, 'idle');
  assert.deepEqual(pill({ route, notices, live: live({ idleMs: 2 * minute }) }).shown, ['idle:1:00']);
});

test('input after an idle notice clears the old alert without claiming a new action', () => {
  const notices = { idle: now - minute };
  const state = pill({ notices, live: live({ active: false, idleMs: second }) });
  assert.equal(state.account, 'online');
  assert.deepEqual(state.shown, []);
  assert.equal(state.tone, 'quiet');
});

test('after activity resumes and stops again, idle counts from the latest stop', () => {
  const resumed = pill({ notices: { idle: now - 10 * minute }, live: live({ idleSince: now - 5 * second }) });
  assert.deepEqual(resumed.shown, ['idle:0:05']);
  assert.equal(resumed.account, 'idle');
  const delayed = pill({ notices: { idle: now - 2 * second }, live: live({ idleMs: minute, idleSince: now - 4 * second }) });
  assert.deepEqual(delayed.shown, ['idle:0:02']);
});

test('Farming unlocks use the base level and tolerate missing or invalid skill data', () => {
  const level = value => status.parseSnapshot(JSON.stringify({
    schemaVersion: 2, lastUpdated: after(0), skills: { FARMING: { level: value, boostedLevel: 104 } }
  })).farmingLevel;
  assert.equal(level(99), 99);
  assert.equal(level(45), 45);
  for (const bad of [0, 100, '99', 5.5, null]) assert.equal(level(bad), null);
  assert.equal(snapshot([]).farmingLevel, null);
});

const varrock = (tiers) => export2({ achievementDiaries: { VARROCK: { easy: false, medium: false, hard: false, elite: false, ...tiers } } });

test('the highest completed Varrock diary tier sets the daily battlestaves', () => {
  assert.equal(varrock({ easy: true, medium: true }).battlestaves, 30);
  assert.equal(varrock({ easy: true }).battlestaves, 15);
  assert.equal(varrock({ easy: true, medium: true, hard: true, elite: true }).battlestaves, 120);
  assert.equal(varrock({ easy: true, medium: true, hard: true }).battlestaves, 60);
  assert.equal(varrock({}).battlestaves, 0);
  assert.equal(varrock({ hard: 'yes' }).battlestaves, null);
  assert.equal(export2({}).battlestaves, null);
});

test('the profit forecast counts tracked herb boxes and battlestaves once, claimed or not', () => {
  const claimed = { herbBoxes: { unlocked: true, claimed: true, claimedCount: 15, max: 15 },
    battlestaves: { unlocked: true, claimed: true }, sand: { unlocked: true, claimed: false } };
  const data = export2({ dailies: claimed, achievementDiaries: { VARROCK: { easy: true, medium: true, hard: false, elite: false } } });
  // Results come from another realm, so compare plain copies.
  const rewards = (snapshot, tracked) => JSON.parse(JSON.stringify(status.profitDailies(snapshot, tracked)));
  assert.deepEqual(rewards(data, ['sand', 'battlestaves', 'herbBoxes']),
    [{ key: 'battlestaves', count: 30 }, { key: 'herbBoxes', count: 15 }]);
  assert.deepEqual(rewards(data, []), []);
  const locked = export2({ dailies: { ...claimed, battlestaves: { unlocked: false, claimed: false } } });
  assert.deepEqual(rewards(locked, ['herbBoxes', 'battlestaves']), [{ key: 'herbBoxes', count: 15 }]);
  assert.deepEqual(rewards(null, ['herbBoxes', 'battlestaves']),
    [{ key: 'herbBoxes', count: null }, { key: 'battlestaves', count: null }]);
  assert.deepEqual(rewards(export2({ dailies: claimed }), ['battlestaves']), [{ key: 'battlestaves', count: null }]);
});
