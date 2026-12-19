.pragma library

// Pure helpers for the RuneLite PiP service. They take the plain objects Hyprland
// reports (`hyprctl clients -j` / `monitors -j`) so they can be tested without
// a compositor.

// RuneLite is a Java (AWT) app under XWayland, so every window it opens carries
// the main class as its WM_CLASS. Older or repackaged builds may report a plain
// "RuneLite" class instead.
var RUNELITE_CLASS = /^(net-runelite-client-RuneLite|com-runelitepip-companion-PipCompanionDev|RuneLite|runelite)$/
// The game frame is titled "RuneLite" or "RuneLite - <character>"; dialogs,
// pop-outs and the splash screen share the class but not this title.
var RUNELITE_TITLE = /^RuneLite( - .+)?$/
var ADDRESS = /^(0x)?[0-9a-fA-F]+$/
// The PiP lives on the laptop panel, which is small in logical pixels (a
// 3024x1964 MacBook panel at 2x scale is only 1512x982), so it starts at
// about a third of the width to stay readable there.
var WIDTH_FRACTION = 0.3
var MAX_HEIGHT_FRACTION = 0.4
var MIN_WIDTH_FRACTION = 0.15
// Built-in laptop panels: eDP (most laptops, Apple Silicon under Asahi),
// LVDS (older laptops) and DSI (tablets, handhelds).
var INTERNAL_MONITOR = /^(eDP|LVDS|DSI)(-|$)/
var MAX_WIDTH_FRACTION = 0.6
var WHEEL_STEP = 1.1 // width factor per wheel notch (120 units)

function windowClass(client) {
  return String((client && (client.class || client.initialClass)) || "")
}

// A mapped RuneLite game frame.
function isGame(client) {
  if (!client || client.mapped === false) return false
  return RUNELITE_CLASS.test(windowClass(client)) && RUNELITE_TITLE.test(String(client.title || ""))
}

// The most recently focused RuneLite client: Hyprland numbers focus history
// from 0. With several clients open, the one you last played wins.
function pickGame(clients) {
  var best = null
  var list = clients || []
  for (var i = 0; i < list.length; i++) {
    if (!isGame(list[i])) continue
    if (!best || list[i].focusHistoryID < best.focusHistoryID) best = list[i]
  }
  return best
}

// The most recently focused Bolt launcher window, which can start RuneLite.
function pickLauncher(clients) {
  var best = null
  var list = clients || []
  for (var i = 0; i < list.length; i++) {
    var client = list[i]
    if (!client || client.mapped === false || windowClass(client) !== "BoltLauncher") continue
    if (!best || client.focusHistoryID < best.focusHistoryID) best = client
  }
  return best
}

// Visible means some monitor shows its workspace, or the special workspace it
// sits on. Only then does the player already see the game.
function isOnScreen(game, monitors) {
  var id = game && game.workspace ? game.workspace.id : null
  if (id === null || id === undefined) return true
  for (var i = 0; i < (monitors || []).length; i++) {
    var active = monitors[i].activeWorkspace
    var special = monitors[i].specialWorkspace
    if (active && active.id === id) return true
    if (special && special.id !== 0 && special.id === id) return true
  }
  return false
}

function isInternal(name) {
  return INTERNAL_MONITOR.test(String(name || ""))
}

// The PiP only ever goes on the laptop's own panel, never an external monitor,
// whichever one has focus. "" when no built-in panel is connected (lid shut,
// or a desktop), and then there is no PiP.
function pipMonitorName(monitors) {
  var list = monitors || []
  for (var i = 0; i < list.length; i++) {
    if (list[i] && list[i].disabled !== true && isInternal(list[i].name)) return String(list[i].name)
  }
  return ""
}

function shouldShow(game, monitors) {
  return !!game && !isOnScreen(game, monitors)
}

// 30% of the screen width, in the game's aspect (16:9 until known), and never
// taller than 40% of the screen.
function pipSize(screenWidth, screenHeight, gameSize) {
  var aspect = aspectOf(gameSize)
  var width = screenWidth * WIDTH_FRACTION
  var height = width / aspect
  var maxHeight = screenHeight * MAX_HEIGHT_FRACTION
  if (height > maxHeight) {
    height = maxHeight
    width = height * aspect
  }
  return { width: Math.round(width), height: Math.round(height) }
}

function aspectOf(gameSize) {
  return gameSize && gameSize[0] > 0 && gameSize[1] > 0 ? gameSize[0] / gameSize[1] : 16 / 9
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value))
}

// Between 15% and 60% of the screen width, and never taller than the screen.
function clampWidth(width, screenWidth, screenHeight, aspect) {
  var max = Math.floor(Math.min(screenWidth * MAX_WIDTH_FRACTION, screenHeight * aspect))
  var min = Math.min(screenWidth * MIN_WIDTH_FRACTION, max)
  return Math.round(clamp(width, min, max))
}

// A rect of the given width (clamped) in the game's aspect, at x/y moved
// inside the screen. Every placement goes through here.
function place(x, y, width, screenWidth, screenHeight, aspect) {
  var w = clampWidth(width, screenWidth, screenHeight, aspect)
  var h = Math.round(w / aspect)
  return {
    x: Math.round(clamp(x, 0, Math.max(0, screenWidth - w))),
    y: Math.round(clamp(y, 0, Math.max(0, screenHeight - h))),
    width: w,
    height: h
  }
}

function moveRect(rect, dx, dy, screenWidth, screenHeight) {
  return place(rect.x + dx, rect.y + dy, rect.width, screenWidth, screenHeight, rect.width / rect.height)
}

// The same PiP at a new width, with the corner opposite the handle held still.
function resizeRect(rect, width, handleRight, handleBottom, screenWidth, screenHeight, aspect) {
  var next = place(rect.x, rect.y, width, screenWidth, screenHeight, aspect)
  var x = handleRight ? rect.x : rect.x + rect.width - next.width
  var y = handleBottom ? rect.y : rect.y + rect.height - next.height
  return place(x, y, next.width, screenWidth, screenHeight, aspect)
}

// About 10% per wheel notch; smooth wheels send fractions of a notch.
function scrollWidth(width, angleDeltaY) {
  return width * Math.pow(WHEEL_STEP, (angleDeltaY || 0) / 120)
}

// The resize handle goes on the corner nearest the screen centre, so it is
// never against a screen edge.
function handleCorner(rect, screenWidth, screenHeight) {
  return {
    right: rect.x + rect.width / 2 < screenWidth / 2,
    bottom: rect.y + rect.height / 2 < screenHeight / 2
  }
}

// Bottom-right, `margins` ({ right, bottom }) in from the screen edges.
function defaultRect(screenWidth, screenHeight, gameSize, margins) {
  var aspect = aspectOf(gameSize)
  var size = place(0, 0, pipSize(screenWidth, screenHeight, gameSize).width, screenWidth, screenHeight, aspect)
  return place(screenWidth - size.width - margins.right, screenHeight - size.height - margins.bottom,
    size.width, screenWidth, screenHeight, aspect)
}

// Placements are stored as fractions of the screen ({ x, y, width }: left,
// top and width), so they survive a change of resolution.
function toFractions(rect, screenWidth, screenHeight) {
  return { x: rect.x / screenWidth, y: rect.y / screenHeight, width: rect.width / screenWidth }
}

function fromFractions(state, screenWidth, screenHeight, gameSize) {
  return place(state.x * screenWidth, state.y * screenHeight, state.width * screenWidth,
    screenWidth, screenHeight, aspectOf(gameSize))
}

// Stored state text -> { x, y, width } with the numbers clamped, or null
// (use the default) when it is missing or not that shape.
function parseState(text) {
  var data
  try { data = JSON.parse(String(text)) } catch (e) { return null }
  if (!data || typeof data !== "object") return null
  var keys = ["x", "y", "width"]
  for (var i = 0; i < keys.length; i++) {
    if (typeof data[keys[i]] !== "number" || !isFinite(data[keys[i]])) return null
  }
  return {
    x: clamp(data.x, 0, 1),
    y: clamp(data.y, 0, 1),
    width: clamp(data.width, MIN_WIDTH_FRACTION, MAX_WIDTH_FRACTION)
  }
}

// Hyprland here runs a Lua config, so dispatches use the hl.dsp form. The
// address is checked first because it ends up inside Lua source.
function focusCommand(address) {
  var value = String(address || "")
  if (!ADDRESS.test(value)) return ""
  if (value.indexOf("0x") !== 0) value = "0x" + value
  return 'hl.dsp.focus({ window = "address:' + value + '" })'
}

// RuneLite reports through desktop notifications (notify-send on Linux) titled
// "RuneLite" or "RuneLite - <character>". Idle Notifier sends "You are now
// idle!" and, about 20 seconds before an idle logout, "You are about to log
// out from idling too long!". The Nightmare Zone plugin sends "Absorption
// points below: <its threshold>" and "A power-up has spawned: Power surge".
var NOTICE_SOURCE = /^runelite\b/i
var NOTICES = [
  { kind: "idle", body: /\bnow idle\b/i },
  { kind: "logout", body: /\babout to log out from idling\b/i },
  { kind: "surge", body: /\bpower-up has spawned: power surge\b/i },
  { kind: "absorption", body: /\babsorption points below: (\d{1,4})\b/i }
]

// { appName, summary, body } of a desktop notification -> { kind, threshold? }
// for the RuneLite notices above, otherwise null.
function readNotice(notice) {
  if (!notice) return null
  if (!NOTICE_SOURCE.test(String(notice.appName || "")) && !NOTICE_SOURCE.test(String(notice.summary || ""))) return null
  var body = String(notice.body || "")
  for (var i = 0; i < NOTICES.length; i++) {
    var match = NOTICES[i].body.exec(body)
    if (match) return match[1] ? { kind: NOTICES[i].kind, threshold: Number(match[1]) } : { kind: NOTICES[i].kind }
  }
  return null
}

// Notices received since RuneLite last had focus: { idle, logout, surge,
// absorption } map to when each arrived, and threshold is the absorption
// level the last warning named.
function addNotice(notices, read, now) {
  var next = {}
  for (var key in notices) next[key] = notices[key]
  next[read.kind] = now
  if (read.threshold !== undefined) next.threshold = read.threshold
  return next
}

// RuneLite adds the character name to its title while logged in.
function isLoggedIn(client) {
  return isGame(client) && / - .+$/.test(String(client.title))
}

// Reads `dbus-monitor` output one line at a time. A Notify call lists its
// strings in order (app name, icon, summary, body) at the top indentation; the
// nested action and hint strings are indented further and come after the body.
// feed() returns { appName, icon, summary, body } on the line that completes a
// call, otherwise null. A string that spans lines abandons that call.
function createNoticeParser() {
  var strings = null
  return {
    feed: function (line) {
      var text = String(line)
      if (/^method call .* member=Notify\s*$/.test(text)) {
        strings = []
        return null
      }
      if (strings === null) return null
      if (/^(signal|method call|method return|error) /.test(text)) {
        strings = null
        return null
      }
      if (!/^ {3}string "/.test(text)) return null
      var match = /^ {3}string "(.*)"$/.exec(text)
      if (!match) {
        strings = null
        return null
      }
      strings.push(match[1])
      if (strings.length < 4) return null
      var notice = { appName: strings[0], icon: strings[1], summary: strings[2], body: strings[3] }
      strings = null
      return notice
    }
  }
}
