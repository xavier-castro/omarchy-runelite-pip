const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const market = vm.createContext({});
const source = fs.readFileSync(`${__dirname}/../MarketModel.js`, 'utf8');
vm.runInContext(source.replace(/^\.pragma library\s*$/m, ''), market);

const minute = 60_000;
const now = Date.parse('2026-12-18T22:00:00Z');
const seconds = (time) => Math.floor(time / 1000);
const output = (latest, hourly) => JSON.stringify(latest) + market.SEPARATOR + JSON.stringify(hourly) + market.SEPARATOR;

// A market where a few pairs trade, all recently. Willow is a fallback
// variety; redwood and celastrus are thin niche spikes.
function sample({ tradedAt = now - 5 * minute, hourStart = now - 70 * minute } = {}) {
  const time = seconds(tradedAt);
  const quote = (high, low) => ({ high, highTime: time, low, lowTime: time });
  const hour = (avgHighPrice, highPriceVolume, avgLowPrice, lowPriceVolume) =>
    ({ avgHighPrice, highPriceVolume, avgLowPrice, lowPriceVolume });
  const latest = { data: {
    5354: quote(4, 3),
    5314: quote(1100, 1000), 5372: quote(2400, 2200),
    5315: quote(10000, 9800), 5373: quote(11900, 11600),
    5288: quote(700, 650), 5501: quote(1900, 1800),
    5313: quote(30, 20), 5371: quote(450, 400),
    22871: quote(12000, 11000), 22859: quote(31000, 30000),
    22869: quote(20000, 19000), 22856: quote(29000, 28000),
  } };
  const hourly = { timestamp: seconds(hourStart), data: {
    5354: hour(5, 9000, 3, 9000),
    5314: hour(1050, 500, 990, 500), 5372: hour(2500, 400, 2300, 400),
    5315: hour(10200, 150, 9700, 150), 5373: hour(12000, 600, 11500, 90),
    5288: hour(690, 1000, 640, 600), 5501: hour(1850, 450, 1750, 900),
    5313: hour(27, 1000, 20, 500), 5371: hour(550, 800, 400, 2000),
    22871: hour(12000, 4, 11000, 60), 22859: hour(31000, 50, 30000, 50),
    22869: hour(20000, 200, 19000, 200), 22856: hour(29000, 3, 28000, 300),
  } };
  return { latest, hourly };
}

const ranked = (data, at = now) => market.rankedTrades(market.parsePrices(output(data.latest, data.hourly)), at);
// Results come from another realm, so compare plain copies.
const plain = (value) => JSON.parse(JSON.stringify(value));
const names = (result) => plain(result.trades.map((trade) => trade.sapling));
const column = (result, key) => plain(result.trades.map((trade) => trade[key]));

test('the table holds the 18 seed and sapling pairs with distinct ids', () => {
  assert.equal(market.SAPLINGS.length, 18);
  const ids = market.SAPLINGS.flatMap((pair) => [pair.seedId, pair.saplingId]).concat(market.POT);
  assert.equal(new Set(ids).size, ids.length);
});

test('the three best mainstream trades rank by estimated batch profit', () => {
  const result = ranked(sample());
  assert.equal(result.state, 'trade');
  assert.deepEqual(names(result), ['Papaya sapling', 'Maple sapling', 'Yew sapling']);
  // Maple: buy max(1100, 1050), sell min(2200, 2300), pot max(4, 5), 2% tax.
  const maple = result.trades[1];
  assert.equal(maple.seed, 'Maple seed');
  assert.equal(maple.buy, 1100);
  assert.equal(maple.sell, 2200);
  assert.equal(maple.pot, 5);
  assert.equal(maple.each, 2200 - 44 - 1100 - 5);
  // A fifth of the 400 saplings sold instantly last hour.
  assert.equal(maple.quantity, 80);
  assert.equal(maple.total, 1051 * 80);
  assert.deepEqual(column(result, 'total'), [1010 * 180, 1051 * 80, 1065 * 18]);
});

test('a cheaper, newer sapling purchase caps the estimated sale price', () => {
  const data = sample();
  const yew = data.latest.data[5373];
  yew.high = 11000;
  yew.highTime = yew.lowTime + 30;
  assert.equal(ranked(data).trades.find((t) => t.seed === 'Yew seed').sell, 11000);
  yew.highTime = yew.lowTime - 30;
  assert.equal(ranked(data).trades.find((t) => t.seed === 'Yew seed').sell, 11500);
});

test('a more expensive, newer seed sale raises the estimated seed cost', () => {
  const data = sample();
  const maple = data.latest.data[5314];
  maple.low = 1200;
  maple.lowTime = maple.highTime + 30;
  assert.equal(ranked(data).trades.find((t) => t.seed === 'Maple seed').buy, 1200);
  maple.lowTime = maple.highTime - 30;
  assert.equal(ranked(data).trades.find((t) => t.seed === 'Maple seed').buy, 1100);
});

test('a fallback variety fills a slot only when mainstream trades run out', () => {
  const data = sample();
  // Willow earns more per batch than yew but still ranks after it.
  assert.ok(!names(ranked(data)).includes('Willow sapling'));
  data.latest.data[5373].low = 9000;
  const result = ranked(data);
  assert.deepEqual(names(result), ['Papaya sapling', 'Maple sapling', 'Willow sapling']);
  assert.equal(result.trades[2].quantity, 200);
});

test('thin niche spikes never win however large the margin', () => {
  const data = sample();
  // Redwood: 4 seeds bought last hour. Celastrus: 3 sapling buyers.
  for (const id of [5288, 5314, 5315, 5313]) delete data.hourly.data[id];
  assert.deepEqual(plain(ranked(data)), { state: 'none', trades: [] });
  data.hourly.data[22871].highPriceVolume = 25;
  data.hourly.data[22856].highPriceVolume = 25;
  assert.deepEqual(names(ranked(data)), ['Celastrus sapling', 'Redwood sapling']);
});

test('every instant side needs at least 25 units last hour', () => {
  const data = sample();
  data.hourly.data[5288].lowPriceVolume = 24;
  assert.ok(!names(ranked(data)).includes('Papaya sapling'));
  data.hourly.data[5288].lowPriceVolume = 25;
  data.hourly.data[5501].highPriceVolume = 24;
  assert.ok(!names(ranked(data)).includes('Papaya sapling'));
});

test('the batch is a fifth of the thinner side, the pot turnover and the buy limit', () => {
  const data = sample();
  data.hourly.data[5314].highPriceVolume = 60;
  assert.equal(ranked(data).trades.find((trade) => trade.seed === 'Maple seed').quantity, 12);
  data.hourly.data[5288].highPriceVolume = 5000;
  data.hourly.data[5501].lowPriceVolume = 5000;
  assert.equal(ranked(data).trades[0].quantity, 200);
  data.hourly.data[5354].highPriceVolume = 50;
  assert.deepEqual(column(ranked(data), 'quantity'), [10, 10, 10]);
});

test('equal profits keep table order', () => {
  const data = sample();
  // Maple and yew both earn 1065 gp on 120 saplings.
  data.latest.data[5372].low = 2214;
  for (const id of [5314, 5315]) data.hourly.data[id].highPriceVolume = 600;
  for (const id of [5372, 5373]) data.hourly.data[id].lowPriceVolume = 600;
  const result = ranked(data);
  assert.equal(result.trades[1].total, result.trades[2].total);
  assert.deepEqual(names(result).slice(1), ['Maple sapling', 'Yew sapling']);
});

test('the sale tax is capped at five million', () => {
  assert.equal(market.tax(49), 0);
  assert.equal(market.tax(2200), 44);
  assert.equal(market.tax(1_000_000_000), 5_000_000);
});

test('unprofitable fresh prices report no trade', () => {
  const data = sample();
  for (const id of [5372, 5373, 5501, 5371, 22859, 22856]) data.latest.data[id].low = 10;
  assert.deepEqual(plain(ranked(data)), { state: 'none', trades: [] });
});

test('old trades or an old hourly bucket never produce a tip', () => {
  assert.equal(ranked(sample({ tradedAt: now - 31 * minute })).state, 'stale');
  assert.equal(ranked(sample({ hourStart: now - 136 * minute })).state, 'stale');
  assert.equal(ranked(sample(), now + 26 * minute).state, 'stale');
  assert.equal(ranked(sample({ tradedAt: now - 31 * minute })).trades.length, 0);
});

test('a pair with any missing price is skipped', () => {
  const data = sample();
  delete data.hourly.data[5372];
  assert.ok(!names(ranked(data)).includes('Maple sapling'));
  for (const id of [5373, 5501, 5371, 22859, 22856]) delete data.latest.data[id].lowTime;
  assert.equal(ranked(data).state, 'unavailable');
});

test('failed or truncated responses leave prices unavailable', () => {
  const { latest, hourly } = sample();
  assert.equal(market.parsePrices(''), null);
  assert.equal(market.parsePrices(JSON.stringify(latest) + market.SEPARATOR + market.SEPARATOR), null);
  assert.equal(market.parsePrices(output(latest, hourly).slice(0, -20)), null);
  assert.equal(market.rankedTrades(null, now).state, 'unavailable');
  assert.equal(market.rankedTrades(null, now).trades.length, 0);
});

test('the real Wiki sample ranks papaya, maple and calquat saplings', () => {
  const { latest, hourly } = JSON.parse(fs.readFileSync(`${__dirname}/fixtures/wiki-prices.json`, 'utf8'));
  const result = market.rankedTrades(market.parsePrices(output(latest, hourly)), Date.parse('2026-12-19T04:05:00Z'));
  // Palm and dragonfruit seeds traded once or twice in the hour, so they drop out.
  assert.deepEqual(names(result), ['Papaya sapling', 'Maple sapling', 'Calquat sapling']);
  assert.deepEqual(plain(result.trades.map((trade) => [trade.buy, trade.sell, trade.quantity, trade.total])), [
    [889, 1737, 180, 145_800],
    [1119, 2200, 41, 42_353],
    [250, 902, 39, 24_570],
  ]);
});

test('each real Wiki trade copies as two lines naming what to buy and sell', () => {
  const { latest, hourly } = JSON.parse(fs.readFileSync(`${__dirname}/fixtures/wiki-prices.json`, 'utf8'));
  const { trades } = market.rankedTrades(market.parsePrices(output(latest, hourly)), Date.parse('2026-12-19T04:05:00Z'));
  const template = JSON.parse(fs.readFileSync(`${__dirname}/../i18n/en.json`, 'utf8'))['market.note'];
  const gp = (value) => value.toLocaleString('en-US');
  assert.deepEqual(plain(trades.map((trade) => market.noteText(template, trade, gp))), [
    'Buy Papaya tree seed · 889 gp\nSell Papaya sapling · 1,737 gp',
    'Buy Maple seed · 1,119 gp\nSell Maple sapling · 2,200 gp',
    'Buy Calquat tree seed · 250 gp\nSell Calquat sapling · 902 gp',
  ]);
});

test('prices refresh at most once a minute and never while a request runs', () => {
  assert.equal(market.shouldFetch(0, false, now), true);
  assert.equal(market.shouldFetch(now - 59000, false, now), false);
  assert.equal(market.shouldFetch(now - minute, false, now), true);
  assert.equal(market.shouldFetch(now - minute, true, now), false);
});

test('the request names the plugin and sends no character data', () => {
  const command = market.fetchCommand(now + 15 * minute);
  assert.equal(command[command.indexOf('--user-agent') + 1], market.USER_AGENT);
  assert.deepEqual([...command.slice(-2)], [
    'https://prices.runescape.wiki/api/v1/osrs/latest',
    'https://prices.runescape.wiki/api/v1/osrs/1h?timestamp=' + seconds(now - 60 * minute),
  ]);
});

test('a fresh request switches hourly buckets after the publication delay', () => {
  const query = (at) => new URL(market.fetchCommand(at).at(-1)).searchParams.get('timestamp');
  assert.equal(Number(query(now + 5 * minute - 1)), seconds(now - 120 * minute));
  assert.equal(Number(query(now + 5 * minute)), seconds(now - 60 * minute));
});
