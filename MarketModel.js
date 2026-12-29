.pragma library

// Farming and seed -> sapling margins from the OSRS Wiki real-time prices API. Pure
// functions over the response text, so the rules run under Node.

var API = "https://prices.runescape.wiki/api/v1/osrs/"
var USER_AGENT = "omarchy-runelite-pip (+https://github.com/xavier-castro/omarchy-runelite-pip)"
// curl prints this after each response body. JSON escapes control characters
// inside strings, so the byte never occurs within a valid body.
var SEPARATOR = "\u001e"
var MIN_REFRESH = 60000
var MAX_TRADE_AGE = 30 * 60000
var MAX_HOUR_AGE = 135 * 60000
// Wiki timestamps can run slightly ahead of the local clock.
var CLOCK_SKEW = 60000
// Every sapling recommendation assumes buying this many seeds.
var BATCH_SIZE = 200
var POT = 5354
var TAX_RATE = 0.02
var TAX_CAP = 5000000
var TOP_TRADES = 3
// Minimum units traded on each side last hour.
var MIN_VOLUME = 25

// Mainstream pairs are the trees players train on, which rank ahead of the rest.
var SAPLINGS = [
  { seed: "Acorn", seedId: 5312, sapling: "Oak sapling", saplingId: 5370 },
  { seed: "Apple tree seed", seedId: 5283, sapling: "Apple sapling", saplingId: 5496 },
  { seed: "Willow seed", seedId: 5313, sapling: "Willow sapling", saplingId: 5371 },
  { seed: "Banana tree seed", seedId: 5284, sapling: "Banana sapling", saplingId: 5497 },
  { seed: "Teak seed", seedId: 21486, sapling: "Teak sapling", saplingId: 21477 },
  { seed: "Orange tree seed", seedId: 5285, sapling: "Orange sapling", saplingId: 5498 },
  { seed: "Curry tree seed", seedId: 5286, sapling: "Curry sapling", saplingId: 5499 },
  { seed: "Maple seed", seedId: 5314, sapling: "Maple sapling", saplingId: 5372, mainstream: true },
  { seed: "Pineapple seed", seedId: 5287, sapling: "Pineapple sapling", saplingId: 5500 },
  { seed: "Mahogany seed", seedId: 21488, sapling: "Mahogany sapling", saplingId: 21480, mainstream: true },
  { seed: "Papaya tree seed", seedId: 5288, sapling: "Papaya sapling", saplingId: 5501, mainstream: true },
  { seed: "Yew seed", seedId: 5315, sapling: "Yew sapling", saplingId: 5373, mainstream: true },
  { seed: "Palm tree seed", seedId: 5289, sapling: "Palm sapling", saplingId: 5502, mainstream: true },
  { seed: "Calquat tree seed", seedId: 5290, sapling: "Calquat sapling", saplingId: 5503, mainstream: true },
  { seed: "Magic seed", seedId: 5316, sapling: "Magic sapling", saplingId: 5374, mainstream: true },
  { seed: "Dragonfruit tree seed", seedId: 22877, sapling: "Dragonfruit sapling", saplingId: 22866, mainstream: true },
  { seed: "Celastrus seed", seedId: 22869, sapling: "Celastrus sapling", saplingId: 22856 },
  { seed: "Redwood tree seed", seedId: 22871, sapling: "Redwood sapling", saplingId: 22859 }
]

var ULTRACOMPOST = 21483
var CROP_TRADE_AGE = 60 * 60000
var DAILY_INPUT_VOLUME = 1000
var DAILY_PRODUCE_VOLUME = 5000

// Estimated full harvests at 99 Farming. A refill time means the plant stays in the patch.
var CROPS = [
  { patch: "allotment", seed: "Potato", seedId: 5318, produce: 1942, level: 1, count: 3, grow: 40, harvest: 25 },
  { patch: "allotment", seed: "Onion", seedId: 5319, produce: 1957, level: 5, count: 3, grow: 40, harvest: 25 },
  { patch: "allotment", seed: "Cabbage", seedId: 5324, produce: 1965, level: 7, count: 3, grow: 40, harvest: 25 },
  { patch: "allotment", seed: "Tomato", seedId: 5322, produce: 1982, level: 12, count: 3, grow: 40, harvest: 25 },
  { patch: "allotment", seed: "Sweetcorn", seedId: 5320, produce: 5986, level: 20, count: 3, grow: 60, harvest: 25 },
  { patch: "allotment", seed: "Strawberry", seedId: 5323, produce: 5504, level: 31, count: 3, grow: 60, harvest: 25 },
  { patch: "allotment", seed: "Watermelon", seedId: 5321, produce: 5982, level: 47, count: 3, grow: 80, harvest: 25 },
  { patch: "allotment", seed: "Snape grass", seedId: 22879, produce: 231, level: 61, count: 3, grow: 70, harvest: 35 },
  { patch: "hops", seed: "Barley", seedId: 5305, produce: 6006, level: 3, count: 4, grow: 40, harvest: 27 },
  { patch: "hops", seed: "Hammerstone", seedId: 5307, produce: 5994, level: 4, count: 4, grow: 40, harvest: 27 },
  { patch: "hops", seed: "Asgarnian", seedId: 5308, produce: 5996, level: 8, count: 4, grow: 50, harvest: 27 },
  { patch: "hops", seed: "Jute", seedId: 5306, produce: 5931, level: 13, count: 3, grow: 50, harvest: 27 },
  { patch: "hops", seed: "Yanillian", seedId: 5309, produce: 5998, level: 16, count: 4, grow: 60, harvest: 27 },
  { patch: "hops", seed: "Flax", seedId: 31541, produce: 1779, level: 18, count: 3, grow: 60, harvest: 35 },
  { patch: "hops", seed: "Krandorian", seedId: 5310, produce: 6000, level: 21, count: 4, grow: 70, harvest: 27 },
  { patch: "hops", seed: "Wildblood", seedId: 5311, produce: 6002, level: 28, count: 4, grow: 80, harvest: 27 },
  { patch: "hops", seed: "Hemp", seedId: 31543, produce: 31457, level: 37, count: 3, grow: 80, harvest: 25 },
  { patch: "hops", seed: "Cotton", seedId: 31545, produce: 31460, level: 71, count: 3, grow: 100, harvest: 15 },
  { patch: "herb", seed: "Guam", seedId: 5291, produce: 199, level: 9, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Marrentill", seedId: 5292, produce: 201, level: 14, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Tarromin", seedId: 5293, produce: 203, level: 19, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Harralander", seedId: 5294, produce: 205, level: 26, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Ranarr", seedId: 5295, produce: 207, level: 32, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Toadflax", seedId: 5296, produce: 3049, level: 38, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Irit", seedId: 5297, produce: 209, level: 44, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Avantoe", seedId: 5298, produce: 211, level: 50, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Kwuarm", seedId: 5299, produce: 213, level: 56, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Snapdragon", seedId: 5300, produce: 3051, level: 62, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Huasca", seedId: 30088, produce: 30094, level: 65, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Cadantine", seedId: 5301, produce: 215, level: 67, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Lantadyme", seedId: 5302, produce: 2485, level: 73, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Dwarf weed", seedId: 5303, produce: 217, level: 79, count: 1, grow: 80, harvest: 9 },
  { patch: "herb", seed: "Torstol", seedId: 5304, produce: 219, level: 85, count: 1, grow: 80, harvest: 9 },
  { patch: "flower", seed: "Limpwurt", seedId: 5100, produce: 225, level: 26, count: 1, grow: 20, harvest: 8 },
  { patch: "seaweed", seed: "Seaweed spore", seedId: 21490, produce: 21504, level: 23, count: 1, grow: 40, harvest: 33, loss: 20 },
  { patch: "bush", seed: "Jangerberry", seedId: 5104, produce: 247, level: 48, count: 1, grow: 160, harvest: 15, refill: 80 },
  { patch: "bush", seed: "Poison ivy", seedId: 5106, produce: 6018, level: 70, count: 1, grow: 160, harvest: 15, refill: 80 },
  { patch: "bush", seed: "Whiteberry", seedId: 5105, produce: 239, level: 59, count: 1, grow: 160, harvest: 15, refill: 80 },
  { patch: "cactus", seed: "Cactus", seedId: 5280, produce: 6016, level: 55, count: 1, grow: 560, harvest: 10, refill: 75 },
  { patch: "fruit", seed: "Papaya sapling", seedId: 5501, produce: 5972, level: 57, count: 1, grow: 960, harvest: 6, refill: 240 },
  { patch: "fruit", seed: "Palm sapling", seedId: 5502, produce: 5974, level: 68, count: 1, grow: 960, harvest: 6, refill: 240 }
]

// The fixed route in Farming → Route, by seed: patches replanted each run, and
// established bushes and cacti that regrow between runs.
var ROUTE = [
  { key: "ranarr", seedId: 5295, patches: 9 },
  { key: "jute", seedId: 5306, patches: 4 },
  { key: "whiteberry", seedId: 5105, patches: 3 },
  { key: "cactus", seedId: 5280, patches: 2 }
]
// A bottomless bucket gets two charges per ultracompost.
var COMPOST_CHARGES = 2
// Per run: stony and icy basalt, Catherby and Civitas tablets, a teleport card
// for the Chronicle, two redirected house tablets and an eighth of a ring of dueling(8).
var TRAVEL = [[22601, 1], [22599, 1], [24961, 1], [28824, 1], [13658, 1], [8013, 2], [2552, 1 / 8]]
// An NMZ herb box rolls the herb table seven times. Each pair is a grimy herb and its weight out of 128.
var HERB_BOX = { rolls: 7, herbs: [[199, 32], [201, 24], [203, 18], [205, 14], [207, 11], [209, 8], [211, 6],
  [213, 5], [215, 4], [2485, 3], [217, 3]] }
var BATTLESTAFF = 1391
var BATTLESTAFF_COST = 7000

function curlCommand() {
  return ["curl", "--silent", "--show-error", "--fail", "--connect-timeout", "5", "--max-time", "15",
    "--user-agent", USER_AGENT]
}

function fetchCommand(now) {
  // The unqualified hourly endpoint can lag a full bucket. Allow five minutes
  // for publication before switching to the hour that just closed.
  var hourStart = (Math.floor((now - 5 * 60000) / 3600000) - 1) * 3600
  return curlCommand().concat(["--write-out", SEPARATOR, API + "latest", API + "1h?timestamp=" + hourStart])
}

function isPrice(value) {
  return Number.isSafeInteger(value) && value > 0
}

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function readData(text) {
  if (typeof text !== "string" || text.length > 8 * 1024 * 1024) return null
  try {
    var value = JSON.parse(text)
    return value && value.data && typeof value.data === "object" ? value : null
  } catch (error) {
    return null
  }
}

// One trade side: the latest instant price and when it traded, the hourly
// average and volume on that side, and the hourly volume on the other side.
// Seconds become milliseconds.
function side(latest, hour, priceKey, averageKey, volumeKey, otherVolumeKey) {
  var price = latest && latest[priceKey]
  var time = latest && latest[priceKey + "Time"]
  var average = hour && hour[averageKey]
  var volume = hour && hour[volumeKey]
  var otherVolume = hour && hour[otherVolumeKey]
  if (!isPrice(price) || !isCount(time) || !isPrice(average) || !isCount(volume) || !isCount(otherVolume)) return null
  // The two prices update independently. A newer trade on the opposite
  // side can expose a price move that would otherwise inflate the margin.
  var opposite = priceKey === "high" ? "low" : "high"
  var otherTime = latest[opposite + "Time"]
  if (isCount(otherTime) && otherTime > time && isPrice(latest[opposite])) {
    price = priceKey === "high" ? Math.max(price, latest.low) : Math.min(price, latest.high)
  }
  return { price: price, average: average, volume: volume, otherVolume: otherVolume, tradedAt: time * 1000 }
}

// curl output for latest then 1h -> { hourStart, buys, sells } keyed by item
// id, or null when either response is missing or malformed.
function parsePrices(output) {
  var parts = String(output || "").split(SEPARATOR)
  if (parts.length !== 3 || parts[2] !== "") return null
  var latest = readData(parts[0])
  var hourly = readData(parts[1])
  if (!latest || !hourly || !isCount(hourly.timestamp)) return null
  var buys = {}
  var sells = {}
  function buy(id) {
    buys[id] = side(latest.data[id], hourly.data[id], "high", "avgHighPrice", "highPriceVolume", "lowPriceVolume")
  }
  function sell(id) {
    sells[id] = side(latest.data[id], hourly.data[id], "low", "avgLowPrice", "lowPriceVolume", "highPriceVolume")
  }
  buy(POT)
  SAPLINGS.forEach(function (pair) {
    buy(pair.seedId)
    sell(pair.saplingId)
  })
  buy(ULTRACOMPOST)
  CROPS.forEach(function (crop) {
    buy(crop.seedId)
    sell(crop.produce)
  })
  TRAVEL.forEach(function (item) { buy(item[0]) })
  sell(BATTLESTAFF)
  return { hourStart: hourly.timestamp * 1000, buys: buys, sells: sells }
}

function tax(price) {
  return Math.min(TAX_CAP, Math.floor(price * TAX_RATE))
}

function isFresh(time, now, maxAge) {
  var age = now - time
  return age >= -CLOCK_SKEW && age <= maxAge
}

function isTraded(side) {
  return side.volume >= MIN_VOLUME && side.otherVolume >= MIN_VOLUME
}

// The best seed -> sapling flips over the next hour, priced conservatively:
// pay the higher of the latest and hourly buy prices, sell at the lower of the
// latest and hourly sell prices. Every batch is BATCH_SIZE seeds.
// Mainstream pairs rank first, then by batch profit, then table order.
//   { state: "trade", trades: [{ seed, sapling, buy, pot, sell, quantity, each, total, tradedAt }] }
//   { state: "none", trades: [] }   fresh prices, nothing profitable
//   { state: "stale", trades: [] }  prices exist but are too old
//   { state: "unavailable", trades: [] }
function rankedTrades(prices, now) {
  function result(state, trades) { return { state: state, trades: trades || [] } }
  if (!prices) return result("unavailable")
  if (!isFresh(prices.hourStart, now, MAX_HOUR_AGE)) return result("stale")
  var pot = prices.buys[POT]
  if (!pot) return result("unavailable")
  if (!isFresh(pot.tradedAt, now, MAX_TRADE_AGE)) return result("stale")
  var potCost = Math.max(pot.price, pot.average)
  var candidates = []
  var fresh = false
  var stale = false
  SAPLINGS.forEach(function (pair, index) {
    var seed = prices.buys[pair.seedId]
    var sapling = prices.sells[pair.saplingId]
    if (!seed || !sapling) return
    if (!isFresh(seed.tradedAt, now, MAX_TRADE_AGE) || !isFresh(sapling.tradedAt, now, MAX_TRADE_AGE)) {
      stale = true
      return
    }
    fresh = true
    if (!isTraded(seed) || !isTraded(sapling)) return
    var buy = Math.max(seed.price, seed.average)
    var sell = Math.min(sapling.price, sapling.average)
    var each = sell - tax(sell) - buy - potCost
    if (each <= 0) return
    candidates.push({
      index: index, mainstream: !!pair.mainstream,
      trade: {
        seed: pair.seed, sapling: pair.sapling, buy: buy, pot: potCost, sell: sell,
        quantity: BATCH_SIZE, each: each, total: each * BATCH_SIZE,
        tradedAt: Math.min(seed.tradedAt, sapling.tradedAt, pot.tradedAt)
      }
    })
  })
  candidates.sort(function (a, b) {
    return (b.mainstream - a.mainstream) || (b.trade.total - a.trade.total) || (a.index - b.index)
  })
  if (candidates.length) {
    return result("trade", candidates.slice(0, TOP_TRADES).map(function (candidate) { return candidate.trade }))
  }
  if (fresh) return result("none")
  return result(stale ? "stale" : "unavailable")
}

function dailyStart(now) {
  return (Math.floor((now - 5 * 60000) / 86400000) - 1) * 86400
}

function dailyCommand(now) {
  return curlCommand().concat([API + "24h?timestamp=" + dailyStart(now)])
}

function parseDaily(text) {
  var day = readData(text)
  if (!day || !isCount(day.timestamp) || Array.isArray(day.data)) return null
  var quotes = {}
  function add(id) {
    var row = day.data[id]
    if (row && isCount(row.highPriceVolume) && isCount(row.lowPriceVolume)) quotes[id] = row
  }
  add(ULTRACOMPOST)
  CROPS.forEach(function (crop) {
    add(crop.seedId)
    add(crop.produce)
  })
  TRAVEL.forEach(function (item) { add(item[0]) })
  add(BATTLESTAFF)
  if (!quotes[ULTRACOMPOST] || !isPrice(quotes[ULTRACOMPOST].avgHighPrice)) return null
  return { start: day.timestamp, quotes: quotes }
}

function liquid(row, minimum) {
  return row && row.highPriceVolume >= minimum && row.lowPriceVolume >= minimum
}

function rankedCrops(prices, daily, level, now) {
  function empty(state) { return { state: state, crops: [] } }
  if (!prices || !daily) return empty("unavailable")
  if (!isFresh(prices.hourStart, now, MAX_HOUR_AGE) || daily.start !== dailyStart(now)) return empty("stale")

  function inputCost(id, once) {
    var buy = prices.buys[id]
    var day = daily.quotes[id]
    if (!buy || !liquid(day, DAILY_INPUT_VOLUME) || !isPrice(day.avgHighPrice)) return null
    if (!isFresh(buy.tradedAt, now, CROP_TRADE_AGE)) return null
    // A permanent plant only needs one purchase. Its produce must still trade actively.
    if (once ? buy.volume < 1 : !isTraded(buy)) return null
    return Math.max(buy.price, buy.average, day.avgHighPrice)
  }

  var quote = prices.buys[ULTRACOMPOST]
  if (!quote) return empty("unavailable")
  if (!isFresh(quote.tradedAt, now, CROP_TRADE_AGE)) return empty("stale")
  var compost = inputCost(ULTRACOMPOST, false)
  if (!compost) return empty("none")
  var best = {}
  CROPS.forEach(function (crop) {
    if (level && crop.level > level) return
    var buy = inputCost(crop.seedId, crop.refill)
    var sell = prices.sells[crop.produce]
    var day = daily.quotes[crop.produce]
    if (!buy || !sell || !liquid(day, DAILY_PRODUCE_VOLUME) || !isPrice(day.avgLowPrice)) return
    if (!isTraded(sell) || !isFresh(sell.tradedAt, now, CROP_TRADE_AGE)) return
    var price = Math.min(sell.price, sell.average, day.avgLowPrice)
    var proceeds = (price - tax(price)) * crop.harvest
    var cost = buy * crop.count + compost
    var minutes = crop.refill || crop.grow
    var net = crop.refill ? proceeds : Math.floor(proceeds * (100 - (crop.loss || 10)) / 100) - cost
    if (net <= 0) return
    var previous = best[crop.patch]
    if (previous && previous.net * minutes >= net * previous.minutes) return
    best[crop.patch] = {
      patch: crop.patch, seed: crop.seed, count: crop.count, grow: crop.grow, minutes: minutes,
      net: net, rate: Math.round(net * 60 / minutes), setup: crop.refill ? cost : 0,
      volume: day.highPriceVolume + day.lowPriceVolume
    }
  })
  var crops = Object.keys(best).map(function (key) { return best[key] })
  crops.sort(function (a, b) { return b.net * a.minutes - a.net * b.minutes })
  if (!crops.length) return empty("none")
  var skipped = ["allotment", "hops"].filter(function (patch) { return !best[patch] })
  return { state: "ready", crops: crops, skipped: skipped }
}

// A forecast of one day's routine, not gp earned: plan.runs of ROUTE, the
// tracked daily rewards and the first plan.batches ranked sapling trades.
// Prices follow rankedCrops: the highest buy and the lowest sell across the
// latest trade, the last hour and yesterday, less GE tax on each sale. Travel,
// herb boxes and battlestaves may price from yesterday alone. A value is null
// when its prices are missing or old, and net then sums only the priced parts.
//   plan: { runs, batches, dailies: [{ key: "herbBoxes" | "battlestaves", count }] }, count null when unknown
//   { state: "ready" | "partial", net, priced, parts,
//     route: { runs, net, lines: [{ key, quantity, value }] }, with net per run
//     dailies: { net, lines: [{ key, count, value }] },
//     saplings: { batches, state, net, lines: [{ seed, sapling, value }] } }
//   { state: "stale" | "unavailable", net: null, ... } with every list empty
function dailyProfit(prices, daily, trades, plan, now) {
  var runs = plan.runs
  var batches = plan.batches
  function result(state, routeLines, dailies, saplings, priced, parts) {
    var route = { runs: runs, net: sum(routeLines), lines: routeLines }
    var rewards = { net: sum(dailies), lines: dailies }
    var batch = { batches: batches, state: trades.state, net: sum(saplings), lines: saplings }
    return {
      state: state, net: state === "ready" || state === "partial" ? route.net * runs + rewards.net + batch.net : null,
      priced: priced || 0, parts: parts || 0, route: route, dailies: rewards, saplings: batch
    }
  }
  function sum(lines) {
    return lines.reduce(function (total, line) { return total + (line.value || 0) }, 0)
  }
  if (!prices || !daily) return result("unavailable", [], [], [])
  if (!isFresh(prices.hourStart, now, MAX_HOUR_AGE) || daily.start !== dailyStart(now)) return result("stale", [], [], [])

  // Yesterday's average, tightened by a fresh trade. A strict price also needs that trade.
  function price(id, buying, strict) {
    var day = daily.quotes[id]
    var average = day && (buying ? day.avgHighPrice : day.avgLowPrice)
    if (!isPrice(average)) return null
    var live = (buying ? prices.buys : prices.sells)[id]
    if (!live || !isFresh(live.tradedAt, now, CROP_TRADE_AGE)) return strict ? null : average
    return buying ? Math.max(live.price, live.average, average) : Math.min(live.price, live.average, average)
  }
  function proceeds(id, strict) {
    var sale = price(id, false, strict)
    return sale === null ? null : sale - tax(sale)
  }

  var replanted = 0
  var routeLines = ROUTE.map(function (stop) {
    var crop = CROPS.find(function (entry) { return entry.seedId === stop.seedId })
    var sale = proceeds(crop.produce, true)
    var seed = crop.refill ? 0 : price(crop.seedId, true, true)
    if (!crop.refill) replanted += stop.patches
    var each = sale === null || seed === null ? null
      : crop.refill ? sale * crop.harvest
      : Math.floor(sale * crop.harvest * (100 - (crop.loss || 10)) / 100) - seed * crop.count
    return { key: stop.key, quantity: stop.patches, value: each === null ? null : each * stop.patches }
  })
  var compost = price(ULTRACOMPOST, true, true)
  routeLines.push({ key: "compost", quantity: replanted / COMPOST_CHARGES,
    value: compost === null ? null : -Math.round(compost * replanted / COMPOST_CHARGES) })
  var travel = TRAVEL.reduce(function (total, item) {
    var each = price(item[0], true, false)
    return total === null || each === null ? null : total + each * item[1]
  }, 0)
  routeLines.push({ key: "travel", quantity: null, value: travel === null ? null : -Math.round(travel) })

  var rewards = {
    herbBoxes: function () {
      var value = HERB_BOX.herbs.reduce(function (total, herb) {
        var sale = proceeds(herb[0], false)
        return total === null || sale === null ? null : total + sale * herb[1]
      }, 0)
      return value === null ? null : value * HERB_BOX.rolls / 128
    },
    battlestaves: function () {
      var sale = proceeds(BATTLESTAFF, false)
      return sale === null ? null : sale - BATTLESTAFF_COST
    }
  }
  var dailies = plan.dailies.map(function (reward) {
    var each = reward.count === null ? null : rewards[reward.key]()
    return { key: reward.key, count: reward.count, value: each === null ? null : Math.round(each * reward.count) }
  })

  var tradesPriced = trades.state === "trade" || trades.state === "none"
  var saplings = tradesPriced ? trades.trades.slice(0, batches).map(function (trade) {
    return { seed: trade.seed, sapling: trade.sapling, value: trade.total }
  }) : []

  var counted = (runs ? routeLines : []).concat(dailies)
  var parts = counted.length + (batches ? 1 : 0)
  var priced = counted.filter(function (line) { return line.value !== null }).length + (batches && tradesPriced ? 1 : 0)
  return result(priced === parts ? "ready" : "partial", routeLines, dailies, saplings, priced, parts)
}

// A translated "Buy %1 %2 @ %3 gp\nSell %1 %4 @ %5 gp" for each trade, a blank
// line apart. Each is filled in one pass, so an item name can never be read as
// a later placeholder.
function noteText(template, trades, gp) {
  return trades.map(function (trade) {
    var values = [gp(trade.quantity), trade.seed, gp(trade.buy), trade.sapling, gp(trade.sell)]
    return template.replace(/%([1-5])/g, function (match, number) { return values[number - 1] })
  }).join("\n\n")
}

function shouldFetch(fetchedAt, running, now) {
  return !running && (!fetchedAt || now - fetchedAt >= MIN_REFRESH)
}
