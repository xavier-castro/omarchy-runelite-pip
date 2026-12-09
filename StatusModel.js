.pragma library

var VITALS_MAX_AGE = 90000
var BIRDHOUSE_SPACES = [
  "Mushroom Meadow (North)", "Mushroom Meadow (South)",
  "Verdant Valley (Northeast)", "Verdant Valley (Southwest)"
]

function timerHighlighted(route) {
  return route.rows.length > 0 && !route.needsCheck && route.eta < 5 * 60000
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

function prayerTone(points) {
  return points && points.current < 13 ? "yellow" : ""
}

function parseLiveVitals(text, now) {
  var data = readObject(text, 8192)
  if (!data || data.ok !== true || data.loggedIn !== true || !Number.isSafeInteger(data.tickTs)) return null
  var age = now - data.tickTs
  if (age < 0 || age > 5000) return null
  var hp = readPoints(data.hp, data.hpMax)
  var prayer = readPoints(data.prayer, data.prayerMax)
  return hp && prayer ? { hp: hp, prayer: prayer } : null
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
  var birdhouses = Object.create(null)
  var houses = data.timers && data.timers.birdhouses
  if (Array.isArray(houses)) {
    houses.slice(0, 32).forEach(function (house) {
      if (!house || BIRDHOUSE_SPACES.indexOf(house.space) === -1) return
      var state = house.state === "SEEDED" ? "GROWING"
        : house.state === "READY" ? "HARVESTABLE" : house.state
      birdhouses[house.space] = { state: state, readyAt: timestamp(house.readyAt) }
    })
  }
  return {
    updatedAt: updatedAt,
    hp: readPoints(vitals.currentHitpoints, vitals.maxHitpoints),
    prayer: readPoints(vitals.currentPrayer, vitals.maxPrayer),
    herbs: herbs,
    birdhouses: birdhouses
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
      case "BUILT": state = "unseeded"; break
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
