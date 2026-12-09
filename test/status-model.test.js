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

test('Prayer warns below 13 current points, including zero', () => {
  assert.equal(status.prayerTone({ current: 13 }), '');
  assert.equal(status.prayerTone({ current: 12 }), 'yellow');
  assert.equal(status.prayerTone({ current: 0 }), 'yellow');
  assert.equal(status.prayerTone(null), '');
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

test('birdhouse countdown uses the last of all four houses and continues after logout', () => {
  const data = status.parseSnapshot(JSON.stringify({
    schemaVersion: 2, lastUpdated: after(0),
    timers: { birdhouses: Array.from(status.BIRDHOUSE_SPACES, (space, i) => ({
      space, state: 'SEEDED', readyAt: after(10 + i),
    })) },
  }));
  const summarize = (time) => status.summarizeRoute(data.birdhouses, status.BIRDHOUSE_SPACES, time);
  assert.equal(summarize(now).eta, 13 * minute);
  assert.equal(status.timerHighlighted(summarize(now + 8 * minute)), false);
  assert.equal(status.timerHighlighted(summarize(now + 8 * minute + 1)), true);
  assert.equal(summarize(now + 13 * minute).eta, 0);
  assert.equal(summarize(now + 13 * minute).needsCheck, false);
});

test('missing, empty, unseeded and invalid birdhouses prevent a ready highlight', () => {
  for (const badHouse of [null, { state: 'EMPTY' }, { state: 'BUILT' },
    { state: 'UNKNOWN' }, { state: 'SEEDED', readyAt: 'invalid' }]) {
    const houses = Array.from(status.BIRDHOUSE_SPACES, (space) => ({ space, state: 'READY' }));
    if (badHouse) houses[0] = { space: houses[0].space, ...badHouse };
    else houses.shift();
    const data = status.parseSnapshot(JSON.stringify({
      schemaVersion: 2, lastUpdated: after(0), timers: { birdhouses: houses },
    }));
    const route = status.summarizeRoute(data.birdhouses, status.BIRDHOUSE_SPACES, now);
    assert.equal(route.needsCheck, true);
    assert.equal(status.timerHighlighted(route), false);
    if (badHouse?.state === 'BUILT') assert.equal(route.rows[0].state, 'unseeded');
  }
  assert.equal(status.summarizeRoute(snapshot([]).birdhouses, status.BIRDHOUSE_SPACES, now).needsCheck, true);
});

test('saved settings restore the full configuration after bar settings disappear', () => {
  const original = { snapshotPath: '/home/player/snapshot.json', liveVitalsPort: 5030,
    herbPatches: ['Ardougne herb', 'Catherby herb'] };
  const saved = status.parseSavedSettings(JSON.stringify({ schemaVersion: 1, settings: original }));
  assert.deepEqual(JSON.parse(JSON.stringify(status.resolveSettings({}, saved))), original);
  assert.equal(status.resolveSettings({ liveVitalsPort: 5040 }, saved).snapshotPath, original.snapshotPath);
  assert.equal(status.resolveSettings({ liveVitalsPort: 5040 }, saved).liveVitalsPort, 5040);
});

test('explicit empty settings and disabled live vitals override the saved configuration', () => {
  const saved = { snapshotPath: '/home/player/snapshot.json', liveVitalsPort: 5030, herbPatches: ['A'] };
  const resolved = status.resolveSettings({ snapshotPath: '', liveVitalsPort: 0, herbPatches: [] }, saved);
  assert.equal(resolved.snapshotPath, '');
  assert.equal(resolved.liveVitalsPort, 0);
  assert.equal(resolved.herbPatches.length, 0);
});

test('invalid saved settings cannot bypass validation', () => {
  for (const text of ['{', '{}', '{"schemaVersion":2}', 'x'.repeat(16385)]) {
    assert.equal(status.parseSavedSettings(text), null);
  }
  const saved = status.parseSavedSettings(JSON.stringify({ schemaVersion: 1,
    settings: { snapshotPath: 'https://example.com/data.json', liveVitalsPort: 70000, herbPatches: [42] } }));
  assert.equal(saved.snapshotPath, '');
  assert.equal(saved.liveVitalsPort, 0);
  assert.equal(saved.herbPatches.length, 0);
});
