.pragma library

var SPECIAL_KEYS = ["Shift", "Ctrl", "Alt", "Space", "Escape"]
var KEYS = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"]
  .concat("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split(""), SPECIAL_KEYS)

function defaults() {
  return {
    selected: 0,
    profiles: [
      { name: "default", mouse4: "E", mouse5: "F5" },
      { name: "combat", mouse4: "F1", mouse5: "F2" },
      { name: "skilling", mouse4: "Shift", mouse5: "Space" },
      { name: "banking", mouse4: "Escape", mouse5: "Shift" },
      { name: "off", mouse4: "", mouse5: "" }
    ]
  }
}

function select(state, index) {
  if (!Number.isInteger(index) || !state.profiles[index] || index === state.selected) return state
  return { selected: index, profiles: state.profiles }
}

function cycle(state, steps) {
  var count = state.profiles.length
  return select(state, (state.selected + steps % count + count) % count)
}

function assign(state, button, key) {
  var active = state.profiles[state.selected]
  if (active.name === "off" || (button !== "mouse4" && button !== "mouse5")
      || KEYS.indexOf(key) < 0 || active[button] === key) return state
  var profiles = state.profiles.slice()
  profiles[state.selected] = Object.assign({}, active)
  profiles[state.selected][button] = key
  return { selected: state.selected, profiles: profiles }
}

function modified(state) {
  var profile = state.profiles[state.selected]
  var preset = defaults().profiles[state.selected]
  return profile.mouse4 !== preset.mouse4 || profile.mouse5 !== preset.mouse5
}

function reset(state) {
  if (!modified(state)) return state
  var profiles = state.profiles.slice()
  profiles[state.selected] = defaults().profiles[state.selected]
  return { selected: state.selected, profiles: profiles }
}

function serialize(state) {
  var fields = ["v1", state.selected]
  for (var profile of state.profiles) {
    if (profile.name !== "off") fields.push(profile.mouse4, profile.mouse5)
  }
  return fields.join(" ") + "\n"
}

function parse(text) {
  var state = defaults()
  var off = state.profiles.length - 1
  var fields = typeof text === "string" && text.length <= 64 && text.endsWith("\n")
    ? text.slice(0, -1).split(" ") : []
  if (fields.length !== 2 + 2 * off || fields[0] !== "v1" || !/^[0-4]$/.test(fields[1])
      || !fields.slice(2).every(function (key) { return KEYS.indexOf(key) >= 0 })) return select(state, off)
  state.selected = Number(fields[1])
  for (var i = 0; i < off; i++) {
    state.profiles[i].mouse4 = fields[2 + 2 * i]
    state.profiles[i].mouse5 = fields[3 + 2 * i]
  }
  return state
}
