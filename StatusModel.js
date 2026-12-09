.pragma library

var VITALS_MAX_AGE = 90000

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
  var route = Array.isArray(settings.herbPatches) ? settings.herbPatches.slice(0, 32) : []
  return {
    snapshotPath: typeof path === "string" && path.length <= 4096 && /^\/[^\x00-\x1f]+\.json$/.test(path) ? path : "",
    herbPatches: route.filter(function (name, index) {
      return typeof name === "string" && name.trim().length > 0 && name.length <= 100 && route.indexOf(name) === index
    })
  }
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
  return {
    updatedAt: updatedAt,
    hp: readPoints(vitals.currentHitpoints, vitals.maxHitpoints),
    prayer: readPoints(vitals.currentPrayer, vitals.maxPrayer),
    herbs: herbs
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
