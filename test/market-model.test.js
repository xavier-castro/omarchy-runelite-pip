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

test('the three best mainstream trades rank by profit on a batch of 200', () => {
  const result = ranked(sample());
  assert.equal(result.state, 'trade');
  assert.deepEqual(names(result), ['Yew sapling', 'Maple sapling', 'Papaya sapling']);
  // Maple: buy max(1100, 1050), sell min(2200, 2300), pot max(4, 5), 2% tax.
  const maple = result.trades[1];
  assert.equal(maple.seed, 'Maple seed');
  assert.equal(maple.buy, 1100);
  assert.equal(maple.sell, 2200);
  assert.equal(maple.pot, 5);
  assert.equal(maple.each, 2200 - 44 - 1100 - 5);
  assert.equal(maple.quantity, 200);
  assert.equal(maple.total, 1051 * 200);
  assert.deepEqual(column(result, 'each'), [1065, 1051, 1010]);
  assert.deepEqual(column(result, 'total'), [1065 * 200, 1051 * 200, 1010 * 200]);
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
  // Willow: buy 30, sell 2000, 40 tax, 5 pot. 1925 gp beats every mainstream margin.
  data.latest.data[5371].low = 2000;
  data.hourly.data[5371].avgLowPrice = 2000;
  assert.deepEqual(names(ranked(data)), ['Yew sapling', 'Maple sapling', 'Papaya sapling']);
  data.latest.data[5373].low = 9000;
  const result = ranked(data);
  assert.deepEqual(names(result), ['Maple sapling', 'Papaya sapling', 'Willow sapling']);
  assert.equal(result.trades[2].each, 1925);
  assert.equal(result.trades[2].total, 1925 * 200);
});

test('thin niche spikes never win however large the margin', () => {
  const data = sample();
  // Redwood: 4 seeds bought last hour. Celastrus: 3 sapling buyers.
  for (const id of [5288, 5314, 5315, 5313]) delete data.hourly.data[id];
  assert.deepEqual(plain(ranked(data)), { state: 'none', trades: [] });
  data.hourly.data[22871].highPriceVolume = 25;
  data.hourly.data[22856].highPriceVolume = 25;
  // Redwood earns 17,395 gp a sapling and celastrus 7,435.
  assert.deepEqual(names(ranked(data)), ['Redwood sapling', 'Celastrus sapling']);
});

test('every instant side needs at least 25 units last hour', () => {
  const data = sample();
  data.hourly.data[5288].lowPriceVolume = 24;
  assert.ok(!names(ranked(data)).includes('Papaya sapling'));
  data.hourly.data[5288].lowPriceVolume = 25;
  data.hourly.data[5501].highPriceVolume = 24;
  assert.ok(!names(ranked(data)).includes('Papaya sapling'));
});

test('every batch is 200 whatever last hour traded', () => {
  const data = sample();
  data.hourly.data[5314].highPriceVolume = 25;
  data.hourly.data[5373].lowPriceVolume = 25;
  data.hourly.data[5501].lowPriceVolume = 5000;
  data.hourly.data[5354].highPriceVolume = 1;
  const result = ranked(data);
  assert.deepEqual(column(result, 'quantity'), [200, 200, 200]);
  assert.deepEqual(column(result, 'total'), [1065 * 200, 1051 * 200, 1010 * 200]);
});

test('equal profits keep table order', () => {
  const data = sample();
  // Maple: sell 2214, 44 tax, buy 1100, pot 5. Yew also earns 1065 gp.
  data.latest.data[5372].low = 2214;
  const result = ranked(data);
  assert.deepEqual(column(result, 'total'), [1065 * 200, 1065 * 200, 1010 * 200]);
  assert.deepEqual(names(result), ['Maple sapling', 'Yew sapling', 'Papaya sapling']);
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

test('the real Wiki sample ranks maple, papaya and calquat saplings', () => {
  const { latest, hourly } = JSON.parse(fs.readFileSync(`${__dirname}/fixtures/wiki-prices.json`, 'utf8'));
  const result = market.rankedTrades(market.parsePrices(output(latest, hourly)), Date.parse('2026-12-19T04:05:00Z'));
  // Palm and dragonfruit seeds traded once or twice in the hour, so they drop out.
  assert.deepEqual(names(result), ['Maple sapling', 'Papaya sapling', 'Calquat sapling']);
  assert.deepEqual(plain(result.trades.map((trade) => [trade.buy, trade.sell, trade.quantity, trade.total])), [
    [1119, 2200, 200, 206_600],
    [889, 1737, 200, 162_000],
    [250, 902, 200, 126_000],
  ]);
});

const wikiNote = (count) => {
  const { latest, hourly } = JSON.parse(fs.readFileSync(`${__dirname}/fixtures/wiki-prices.json`, 'utf8'));
  const { trades } = market.rankedTrades(market.parsePrices(output(latest, hourly)), Date.parse('2026-12-19T04:05:00Z'));
  const template = JSON.parse(fs.readFileSync(`${__dirname}/../i18n/en.json`, 'utf8'))['market.note'];
  const gp = (value) => value.toLocaleString('en-US');
  return market.noteText(template, trades.slice(0, count), gp);
};

test('one real Wiki trade copies as two lines naming 200 of each item', () => {
  assert.equal(wikiNote(1), 'Buy 200 Maple seed @ 1,119 gp\nSell 200 Maple sapling @ 2,200 gp');
});

test('two real Wiki trades copy in ranked order with a blank line between them', () => {
  assert.equal(wikiNote(2),
    'Buy 200 Maple seed @ 1,119 gp\nSell 200 Maple sapling @ 2,200 gp\n\n' +
    'Buy 200 Papaya tree seed @ 889 gp\nSell 200 Papaya sapling @ 1,737 gp');
});

test('all three real Wiki trades copy as one note with no trailing newline', () => {
  assert.equal(wikiNote(3),
    'Buy 200 Maple seed @ 1,119 gp\nSell 200 Maple sapling @ 2,200 gp\n\n' +
    'Buy 200 Papaya tree seed @ 889 gp\nSell 200 Papaya sapling @ 1,737 gp\n\n' +
    'Buy 200 Calquat tree seed @ 250 gp\nSell 200 Calquat sapling @ 902 gp');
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

function garden(items) {
  const { latest, hourly } = sample();
  const daily = { timestamp: seconds(Date.parse('2026-12-17T00:00:00Z')), data: {} };
  for (const [id, price] of Object.entries({ 21483: 500, ...items })) {
    latest.data[id] = { high: price + 1, low: price, highTime: seconds(now), lowTime: seconds(now) };
    hourly.data[id] = { avgHighPrice: price + 2, avgLowPrice: price, highPriceVolume: 50, lowPriceVolume: 50 };
    daily.data[id] = { avgHighPrice: price + 3, avgLowPrice: price, highPriceVolume: 12000, lowPriceVolume: 8000 };
  }
  return { latest, hourly, daily };
}

function picks({ latest, hourly, daily }, level = 99, at = now) {
  return plain(market.rankedCrops(market.parsePrices(output(latest, hourly)),
    market.parseDaily(JSON.stringify(daily)), level, at));
}

test('rank one crop per patch by growing time, after all seeds, compost, missed harvests and per-item tax', () => {
  const data = garden({ 5306: 7, 5931: 1000, 5309: 7, 5998: 1100, 5320: 7, 5986: 83 });
  const result = picks(data);
  assert.equal(result.state, 'ready');
  // Yanillian earns more per harvest, but jute grows ten minutes faster.
  assert.deepEqual(result.crops.map(c => [c.seed, c.count, c.minutes, c.net, c.rate, c.volume]), [
    ['Jute', 3, 50, 23281, 27937, 20000],
    ['Sweetcorn', 3, 60, 1312, 1312, 20000],
  ]);
  assert.deepEqual(picks(data, 12).crops, []);
  assert.deepEqual(picks(data, 13).crops.map(c => c.seed), ['Jute']);
});

test('a profitable but thin crop loses to a liquid alternative on either side of the market', () => {
  const data = garden({ 5306: 7, 5931: 1000, 31545: 30, 31460: 9000 });
  assert.equal(picks(data).crops[0].seed, 'Cotton');
  for (const [bucket, id, key, min] of [
    ['daily', 31460, 'highPriceVolume', 5000], ['daily', 31460, 'lowPriceVolume', 5000],
    ['daily', 31545, 'lowPriceVolume', 1000], ['hourly', 31545, 'highPriceVolume', 25],
    ['hourly', 31460, 'lowPriceVolume', 25],
  ]) {
    data[bucket].data[id][key] = min - 1;
    assert.equal(picks(data).crops[0].seed, 'Jute');
    data[bucket].data[id][key] = min;
    assert.equal(picks(data).crops[0].seed, 'Cotton');
  }
});

test('low daily proceeds, missing averages or stale quotes cannot justify planting', () => {
  const data = garden({ 22879: 9000, 231: 1200 });
  assert.equal(picks(data).crops[0].seed, 'Snape grass');
  data.daily.data[231].avgLowPrice = 580;
  assert.equal(picks(data).state, 'none');
  data.daily.data[231].avgLowPrice = null;
  assert.deepEqual(picks(data).crops, []);
  data.daily.data[231].avgLowPrice = 1200;
  data.latest.data[231].lowTime -= 3601;
  assert.deepEqual(picks(data).crops, []);
  assert.equal(picks(data, 99, now + 150 * minute).state, 'stale');
});

test('regrowing plants show one-time cost and rate for a full refill without another seed', () => {
  const data = garden({ 5280: 77, 6016: 1500 });
  const cactus = picks(data).crops[0];
  assert.equal(cactus.setup, 583);
  assert.equal(cactus.grow, 560);
  assert.equal(cactus.minutes, 75);
  assert.equal(cactus.net, 14700);
  assert.equal(cactus.rate, 11760);
});

test('a failed or outdated day blocks crops independently of saplings', () => {
  const data = garden({ 5295: 1000, 207: 4000 });
  assert.equal(picks(data).crops[0].seed, 'Ranarr');
  data.daily.timestamp -= 86400;
  assert.equal(picks(data).state, 'stale');
  data.daily = null;
  assert.equal(picks(data).state, 'unavailable');
  assert.equal(ranked(data).state, 'trade');
  assert.equal(market.parseDaily('{'), null);
});

test('the daily price request rolls over after publication and never contains a player identifier', () => {
  const midnight = Date.parse('2026-12-19T00:00:00Z');
  const url = 'https://prices.runescape.wiki/api/v1/osrs/24h?timestamp=';
  assert.equal(market.dailyCommand(midnight + 4 * minute).at(-1), url + seconds(midnight - 2 * 86400000));
  assert.equal(market.dailyCommand(midnight + 5 * minute).at(-1), url + seconds(midnight - 86400000));
});

test('a dry hops market is marked skip while liquid herbs remain available', () => {
  const data = garden({ 5295: 1000, 207: 4000, 5309: 7, 5998: 1100, 5318: 2, 1942: 50 });
  data.hourly.data[5998].lowPriceVolume = 0;
  assert.deepEqual(picks(data).skipped, ['hops']);
  data.hourly.data[5998].lowPriceVolume = 50;
  assert.equal(picks(data).crops.find(c => c.patch === 'hops').count, 4);
  assert.deepEqual(picks(data).skipped, []);
});

test('thin compost or a stale compost quote stops all planting picks', () => {
  const data = garden({ 5295: 100, 207: 4000 });
  data.daily.data[21483].highPriceVolume = 999;
  assert.equal(picks(data).state, 'none');
  data.daily.data[21483].highPriceVolume = 1000;
  data.latest.data[21483].highTime -= 3601;
  assert.equal(picks(data).state, 'stale');
  delete data.daily.data[21483];
  assert.equal(picks(data).state, 'unavailable');
});

test('plant-once inputs can trade slowly but the harvested berries still need buyers', () => {
  const data = garden({ 5105: 100, 239: 710, 5106: 20, 6018: 180 });
  data.hourly.data[5105].highPriceVolume = 1;
  assert.equal(picks(data).crops[0].seed, 'Whiteberry');
  data.hourly.data[239].highPriceVolume = 1;
  assert.equal(picks(data).crops[0].seed, 'Poison ivy');
  data.daily.data[6018].lowPriceVolume = 4999;
  assert.equal(picks(data).state, 'none');
});
