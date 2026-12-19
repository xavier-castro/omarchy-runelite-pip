.pragma library

var VITALS_MAX_AGE = 90000
var LIVE_MAX_AGE = 5000
var DAY = 86400000
// RuneLite logs an idle player out after five minutes outside combat, and
// Idle Notifier warns about 20 seconds before.
var IDLE_LOGOUT = 5 * 60000
var LOGOUT_WARNING = 20000
// The countdown takes over the pill for the last minute.
var LOGOUT_SHOWN = 60000
// Idle readings from the live context start after a minute without input.
var IDLE_SHOWN = 60000
var SURGE_SHOWN = 30000
var MARKET_SHOWN = 30000
var LOW_ABSORPTION = 50
// Inside Nightmare Zone the export reports an instance of template region 9033.
var NMZ_REGION = 9033
var ABSORPTION = /^Absorption \(([1-4])\)$/
var DAILIES = ["herbBoxes", "battlestaves", "pureEssence", "randomRunes", "sand", "bowstrings",
  "ogreArrows", "bonemeal", "dynamite"]

function timerHighlighted(route) {
  return route.rows.length > 0 && !route.needsCheck && route.eta < 5 * 60000
}

function routeReady(route) {
  return route.rows.length > 0 && !route.needsCheck && route.eta <= 0
}

function readObject(text, maxLength) {
  if (typeof text !== "string" || text.length > maxLength) return null
  try {
    var value = JSON.parse(text)
    return value && typeof value === "object" && !Array.isArray(value) ? value : null
  } catch (error) {
    return null
  }
}

function normalizeSettings(settings) {
  settings = settings || {}
  var path = settings.snapshotPath
  var port = settings.liveVitalsPort
  var route = Array.isArray(settings.herbPatches) ? settings.herbPatches.slice(0, 32) : []
  return {
    snapshotPath: typeof path === "string" && path.length <= 4096 && /^\/[^\x00-\x1f]+\.json$/.test(path) ? path : "",
    liveVitalsPort: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 0,
    herbPatches: route.filter(function (name, index) {
      return typeof name === "string" && name.trim().length > 0 && name.length <= 100 && route.indexOf(name) === index
    })
  }
}

function resolveSettings(settings, saved) {
  settings = settings || {}
  saved = saved || {}
  var merged = {}
  ;["snapshotPath", "liveVitalsPort", "herbPatches"].forEach(function (key) {
    merged[key] = Object.prototype.hasOwnProperty.call(settings, key) ? settings[key] : saved[key]
  })
  return normalizeSettings(merged)
}

function parseSavedSettings(text) {
  var data = readObject(text, 16384)
  return data && data.schemaVersion === 1 ? normalizeSettings(data.settings) : null
}

function timestamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value)) return null
  var time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

function readPoints(current, maximum) {
  if (!Number.isInteger(current) || current < 0 || current > 999
    || !Number.isInteger(maximum) || maximum < 1 || maximum > 99) return null
  return { current: current, maximum: maximum }
}

function healthTone(points) {
  if (!points) return ""
  if (points.current >= 50) return "green"
  if (points.current >= 28) return "yellow"
  return "red"
}

function parseLiveVitals(text, now) {
  var data = readObject(text, 8192)
  if (!data || data.ok !== true || data.loggedIn !== true || !Number.isSafeInteger(data.tickTs)) return null
  var age = now - data.tickTs
  if (age < 0 || age > 5000) return null
  var hp = readPoints(data.hp, data.hpMax)
  var prayer = readPoints(data.prayer, data.prayerMax)
  return hp && prayer ? { hp: hp, prayer: prayer, praying: typeof data.praying === "boolean" ? data.praying : null } : null
}

// The companion's context file for the RuneLite process, or "" without one.
function livePath(runtimeDir, pid) {
  if (!Number.isSafeInteger(pid) || pid < 1 || typeof runtimeDir !== "string"
    || !/^\/[^\x00-\x1f]*$/.test(runtimeDir)) return ""
  return runtimeDir.replace(/\/+$/, "") + "/runelite-pip-" + pid + ".json"
}

function isCount(value, maximum) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maximum
}

// One version 1 update from the companion, or null when it is malformed or
// older than five seconds. Each field is checked; one bad field drops it all.
function parseLiveContext(text, now) {
  var data = readObject(text, 4096)
  if (!data || data.version !== 1 || !Number.isSafeInteger(data.tickTs)) return null
  var age = now - data.tickTs
  if (age < 0 || age > LIVE_MAX_AGE) return null
  if (typeof data.combat !== "boolean" || typeof data.nmz !== "boolean"
    || !isCount(data.idleMs, Number.MAX_SAFE_INTEGER)
    || !(data.logoutMs === null || isCount(data.logoutMs, Number.MAX_SAFE_INTEGER))
    || !(data.absorption === null || isCount(data.absorption, 1000))
    || !(data.doses === null || isCount(data.doses, 112))
    || !(data.surgeAt === null || isCount(data.surgeAt, Number.MAX_SAFE_INTEGER))) return null
  return {
    tickTs: data.tickTs, combat: data.combat, idleMs: data.idleMs, logoutMs: data.logoutMs,
    nmz: data.nmz, absorption: data.absorption, doses: data.doses, surgeAt: data.surgeAt
  }
}

// Absorption doses carried, or null when the export has no inventory.
function readDoses(inventory) {
  if (!Array.isArray(inventory)) return null
  var doses = 0
  inventory.slice(0, 28).forEach(function (item) {
    var match = item && typeof item.name === "string" ? ABSORPTION.exec(item.name) : null
    if (match) doses += Number(match[1])
  })
  return doses
}

function readDailies(dailies) {
  if (!dailies || typeof dailies !== "object") return null
  var list = []
  DAILIES.forEach(function (key) {
    var daily = dailies[key]
    if (!daily || typeof daily.unlocked !== "boolean" || typeof daily.claimed !== "boolean") return
    var entry = { key: key, unlocked: daily.unlocked, claimed: daily.claimed, max: null, left: null }
    if (isCount(daily.max, 1000) && isCount(daily.claimedCount, daily.max)) {
      entry.max = daily.max
      entry.left = daily.max - daily.claimedCount
    }
    list.push(entry)
  })
  return list
}

function parseSnapshot(text) {
  var data = readObject(text, 4 * 1024 * 1024)
  if (!data || data.schemaVersion !== 2) return null
  var updatedAt = timestamp(data.lastUpdated)
  if (updatedAt === null) return null

  var vitals = data.vitals || {}
  var farming = data.timers && data.timers.farming
  var herbs = Object.create(null)
  if (Array.isArray(farming)) {
    farming.slice(0, 512).forEach(function (patch) {
      if (!patch || patch.type !== "herb" || typeof patch.patch !== "string"
        || !patch.patch.trim() || patch.patch.length > 100) return
      herbs[patch.patch] = { state: patch.state, readyAt: timestamp(patch.readyAt) }
    })
  }
  var location = data.location
  return {
    updatedAt: updatedAt,
    hp: readPoints(vitals.currentHitpoints, vitals.maxHitpoints),
    prayer: readPoints(vitals.currentPrayer, vitals.maxPrayer),
    herbs: herbs,
    nmz: location && typeof location.instanced === "boolean"
      ? location.instanced && location.regionId === NMZ_REGION : null,
    doses: readDoses(data.inventory),
    dailies: readDailies(data.dailies)
  }
}

function summarizeRoute(herbs, route, now) {
  var latest = now
  var needsCheck = false
  var rows = route.map(function (name) {
    var patch = herbs && herbs[name]
    var state = "unknown"
    var eta = 0
    if (patch) {
      switch (patch.state) {
      case "GROWING":
        if (patch.readyAt !== null) {
          eta = Math.max(0, patch.readyAt - now)
          state = eta > 0 ? "growing" : "ready"
          latest = Math.max(latest, patch.readyAt)
        }
        break
      case "HARVESTABLE": state = "ready"; break
      case "DISEASED": state = "diseased"; break
      case "DEAD": state = "dead"; break
      case "EMPTY": state = "empty"; break
      }
    }
    if (state !== "ready" && state !== "growing") needsCheck = true
    return { name: name, state: state, eta: eta }
  })
  return { rows: rows, needsCheck: needsCheck, eta: latest - now }
}

function vitalsAreFresh(snapshot, now) {
  if (!snapshot) return false
  var age = now - snapshot.updatedAt
  return age >= 0 && age < VITALS_MAX_AGE
}

// Dailies claimable now and the time until the 00:00 UTC reset, or null
// without exported dailies. An export from before the last reset still shows
// yesterday's claims, so every unlocked daily counts as claimable again.
//   { list: [{ key, left }], stale, resetIn }   left is null without a count
function dailyStatus(snapshot, now) {
  if (!snapshot || !snapshot.dailies) return null
  var lastReset = Math.floor(now / DAY) * DAY
  var stale = snapshot.updatedAt < lastReset
  var list = []
  snapshot.dailies.forEach(function (daily) {
    if (!daily.unlocked) return
    if (stale) list.push({ key: daily.key, left: daily.max })
    else if (!daily.claimed && daily.left !== 0) list.push({ key: daily.key, left: daily.left })
  })
  return { list: list, stale: stale, resetIn: lastReset + DAY - now }
}

function clock(seconds) {
  var rest = seconds % 60
  return Math.floor(seconds / 60) + ":" + (rest < 10 ? "0" : "") + rest
}

function compact(value) {
  if (value >= 999500) return (value / 1e6).toFixed(1).replace(/\.0$/, "") + "m"
  if (value >= 10000) return Math.round(value / 1000) + "k"
  if (value >= 1000) return (value / 1000).toFixed(1).replace(/\.0$/, "") + "k"
  return String(value)
}

function recent(at, now, window) {
  return at > 0 && now >= at && now - at < window
}

// What the bar pill shows. Takes plain data:
//   now, running (a RuneLite client is open), snapshot (parseSnapshot),
//   vitals ({ hp, prayer, praying? } or null), notices (Model.addNotice),
//   live (parseLiveContext), route (summarizeRoute), market ({ total, at }
//   when a new best trade arrived)
// and returns at most two readings, highest priority first:
//   { readings: [{ kind, value, progress? }], tone: "danger" | "hot" | "quiet" | "", details }
// An idle or logout reading that ranks first shows alone. Game state needs an
// open client; herbs, dailies and trades do not.
function pillState(input) {
  var now = input.now
  var running = !!input.running
  var live = running && input.live && now - input.live.tickTs <= LIVE_MAX_AGE ? input.live : null
  var notices = (running && input.notices) || {}
  var exported = running && vitalsAreFresh(input.snapshot, now) ? input.snapshot : null
  var vitals = running ? input.vitals : null
  var age = live ? now - live.tickTs : 0

  var nmz = live ? live.nmz : exported ? exported.nmz : null
  var threshold = notices.threshold || LOW_ABSORPTION
  var absorption = live && live.nmz ? live.absorption : null
  var doses = live && live.doses !== null ? live.doses : exported ? exported.doses : null
  var lowAbsorption = nmz !== false && (absorption !== null ? absorption < threshold : !!notices.absorption)
  // Absorption keeps an NMZ player at 1 HP on purpose.
  var absorbing = nmz === true && (absorption > 0 || doses > 0 || !!notices.absorption)
  // Without the companion, active prayer or missing HP suggests combat, unless
  // Idle Notifier has since reported the character idle.
  var combat = live ? live.combat : !!vitals && (vitals.praying === true
    || (!notices.idle && !!vitals.hp && vitals.hp.current < vitals.hp.maximum))
  var idleMs = live ? live.idleMs + age : notices.idle ? now - notices.idle : null
  var logoutMs = live ? (live.logoutMs === null ? null : live.logoutMs - age)
    : notices.logout ? notices.logout + LOGOUT_WARNING - now : null
  var surge = nmz !== false && recent(Math.max(live && live.surgeAt || 0, notices.surge || 0), now, SURGE_SHOWN)
  var dailies = dailyStatus(input.snapshot, now)
  var route = input.route

  var candidates = []
  function add(kind, value, tone, progress) {
    var reading = { kind: kind, value: value }
    if (progress !== undefined) reading.progress = Math.max(0, Math.min(1, progress))
    candidates.push({ reading: reading, tone: tone || "" })
  }
  var nearLogout = logoutMs !== null && logoutMs > 0 && logoutMs <= LOGOUT_SHOWN
  if (lowAbsorption) add("absorption", absorption !== null ? String(absorption) : "<" + threshold, "danger")
  if (nearLogout) add("logout", clock(Math.ceil(logoutMs / 1000)), "danger", logoutMs / LOGOUT_SHOWN)
  if (surge) add("surge", "", "hot")
  if (nmz) {
    if (absorption !== null && !lowAbsorption) add("absorption", String(absorption))
    if (doses !== null) add("doses", String(doses))
  }
  if (combat && vitals) {
    if (vitals.hp && !absorbing)
      add("hp", String(vitals.hp.current), !nmz && healthTone(vitals.hp) === "red" ? "danger" : "")
    if (vitals.prayer && vitals.praying !== false) add("prayer", String(vitals.prayer.current))
  }
  if (!nearLogout && idleMs !== null && !(live && (live.combat || idleMs < IDLE_SHOWN)))
    add("idle", clock(Math.floor(idleMs / 1000)), "", idleMs / IDLE_LOGOUT)
  if (route && routeReady(route)) add("herbs", "")
  else if (route && timerHighlighted(route)) add("herbs", Math.ceil(route.eta / 60000) + "m")
  if (input.market && recent(input.market.at, now, MARKET_SHOWN)) add("market", compact(input.market.total))
  if (dailies && dailies.list.length) add("dailies", String(dailies.list.length))

  var shown = candidates.slice(0, 2)
  if (shown.length && (shown[0].reading.kind === "logout" || shown[0].reading.kind === "idle")) shown.length = 1
  function toned(tone) {
    return shown.some(function (candidate) { return candidate.tone === tone })
  }
  return {
    readings: shown.map(function (candidate) { return candidate.reading }),
    tone: !shown.length ? "quiet" : toned("danger") ? "danger" : toned("hot") ? "hot" : "",
    details: {
      live: !!live, nmz: nmz, combat: combat, absorption: absorption, lowAbsorption: lowAbsorption,
      threshold: threshold, doses: doses, idleMs: idleMs, logoutMs: logoutMs !== null && logoutMs > 0 ? logoutMs : null,
      surge: surge, dailies: dailies
    }
  }
}
