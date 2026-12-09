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
