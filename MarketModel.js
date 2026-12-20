.pragma library

// Seed -> sapling margins from the OSRS Wiki real-time prices API. Pure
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
var BUY_LIMIT = 200
var POT = 5354
var TAX_RATE = 0.02
var TAX_CAP = 5000000
var TOP_TRADES = 3
// Minimum units traded on each side last hour and maximum share per batch.
var MIN_VOLUME = 25
var VOLUME_SHARE = 0.2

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

function fetchCommand(now) {
  // The unqualified hourly endpoint can lag a full bucket. Allow five minutes
  // for publication before switching to the hour that just closed.
  var hourStart = (Math.floor((now - 5 * 60000) / 3600000) - 1) * 3600
  return ["curl", "--silent", "--show-error", "--fail", "--connect-timeout", "5", "--max-time", "15",
    "--user-agent", USER_AGENT, "--write-out", SEPARATOR, API + "latest", API + "1h?timestamp=" + hourStart]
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
  buy(POT)
  SAPLINGS.forEach(function (pair) {
    buy(pair.seedId)
    sells[pair.saplingId] = side(latest.data[pair.saplingId], hourly.data[pair.saplingId],
      "low", "avgLowPrice", "lowPriceVolume", "highPriceVolume")
  })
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
// latest and hourly sell prices. A batch takes a fifth of the seeds bought,
// saplings sold and pots bought instantly last hour, within the buy limit.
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
    var quantity = Math.min(BUY_LIMIT, Math.floor(VOLUME_SHARE * Math.min(seed.volume, sapling.volume, pot.volume)))
    if (each <= 0 || quantity < 1) return
    candidates.push({
      index: index, mainstream: !!pair.mainstream,
      trade: {
        seed: pair.seed, sapling: pair.sapling, buy: buy, pot: potCost, sell: sell,
        quantity: quantity, each: each, total: each * quantity,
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

// A translated "Buy %1 · %2 gp\nSell %3 · %4 gp" filled in one pass, so an
// item name can never be read as a later placeholder.
function noteText(template, trade, gp) {
  var values = [trade.seed, gp(trade.buy), trade.sapling, gp(trade.sell)]
  return template.replace(/%([1-4])/g, function (match, number) { return values[number - 1] })
}

function shouldFetch(fetchedAt, running, now) {
  return !running && (!fetchedAt || now - fetchedAt >= MIN_REFRESH)
}
