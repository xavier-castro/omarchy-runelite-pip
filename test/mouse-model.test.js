const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');

const mouse = vm.createContext({});
const source = fs.readFileSync(`${__dirname}/../MouseModel.js`, 'utf8');
vm.runInContext(source.replace(/^\.pragma library\s*$/m, ''), mouse);

test('each profile has a translated name and every picker key is unique', () => {
  const labels = require('../i18n/en.json');
  for (const profile of mouse.defaults().profiles) assert.ok(labels[`mouse.${profile.name}`]);
  assert.equal(mouse.KEYS.length, 52);
  assert.equal(new Set(mouse.KEYS).size, mouse.KEYS.length);
});

test('scrolling cycles both ways through the presets, including Off', () => {
  let state = mouse.defaults();
  for (const [name, mouse4, mouse5] of [
    ['default', 'E', 'F5'], ['combat', 'F1', 'F2'], ['skilling', 'Shift', 'Space'],
    ['banking', 'Escape', 'Shift'], ['off', '', ''],
  ]) {
    assert.deepEqual({ ...state.profiles[state.selected] }, { name, mouse4, mouse5 });
    state = mouse.cycle(state, 1);
  }
  assert.equal(state.selected, 0);
  const off = mouse.cycle(state, -1);
  assert.equal(off.selected, 4);
  assert.equal(mouse.assign(off, 'mouse4', 'X'), off);
});

test('button edits stay with their profile across switches, Off and restarts', () => {
  const start = mouse.defaults();
  let state = mouse.assign(start, 'mouse5', '7');
  state = mouse.assign(mouse.select(state, 2), 'mouse4', 'F12');
  const saved = mouse.parse(mouse.serialize(mouse.select(state, 4)));
  assert.equal(saved.selected, 4);
  assert.equal(saved.profiles[0].mouse5, '7');
  assert.equal(saved.profiles[2].mouse4, 'F12');
  assert.equal(saved.profiles[2].mouse5, 'Space');
  assert.equal(mouse.parse(mouse.serialize(mouse.assign(start, 'mouse5', 'Ctrl'))).profiles[0].mouse5, 'Ctrl');
  assert.equal(start.profiles[0].mouse5, 'F5');
  assert.equal(mouse.assign(state, 'mouse3', 'A'), state);
  assert.equal(mouse.assign(state, 'mouse4', 'Ctrl+F1'), state);
  assert.equal(mouse.select(state, -1), state);
});

test('reset restores only the selected pair and leaves Off unchanged', () => {
  let state = mouse.assign(mouse.defaults(), 'mouse4', '7');
  state = mouse.assign(mouse.select(state, 1), 'mouse5', 'Space');
  assert.equal(mouse.modified(state), true);
  const restored = mouse.reset(state);
  assert.equal(mouse.modified(restored), false);
  assert.equal(restored.selected, 1);
  assert.equal(restored.profiles[1].mouse5, 'F2');
  assert.equal(restored.profiles[0].mouse4, '7');
  const off = mouse.select(restored, 4);
  assert.equal(mouse.reset(off), off);
});

const malformed = ['', 'v1 0 E F5\n', 'v1 5 E F5 F1 F2 Shift Space Escape Shift\n',
  'v1 0 E F5 F1 F2 Shift Space Escape F13\n', 'v1 0 E F5 F1 F2 Shift Space Escape Shift\nextra',
  'v1 0 Ctrl+E F5 F1 F2 Shift Space Escape Shift\n', 'v1 0 ' + 'A'.repeat(100)];

test('malformed state selects Off', () => {
  for (const record of malformed) {
    const state = mouse.parse(record);
    assert.equal(state.profiles[state.selected].name, 'off');
  }
});

test('Hyprland binds only the given mice and checks focus and the current profile on every press', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pip-mouse-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'omarchy-runelite-pip'));
  const defaults = mouse.defaults();
  const records = [defaults, mouse.select(defaults, 2),
    mouse.assign(mouse.select(defaults, 3), 'mouse5', '9'), mouse.select(defaults, 4)];
  const allKeys = Array.from(mouse.KEYS, key => mouse.serialize(mouse.assign(defaults, 'mouse4', key)));
  const run = spawnSync('lua', ['-', ...records.map(mouse.serialize), ...malformed, ...allKeys], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, XDG_STATE_HOME: dir },
    input: `
      local mice, callbacks, events = {}, {}, {}
      local focused, main, accepted = nil, {}, true
      local function bind(button, description, callback, options)
        assert(options.auto_consuming and options.device.list == mice)
        assert(not callbacks[button])
        callbacks[button] = callback
      end
      hl = {
        get_active_window = function() return focused end,
        dsp = { send_key_state = function(event) return event end },
        dispatch = function(event)
          assert(event.mods == "")
          table.insert(events, event.state .. " " .. event.key)
          return { ok = accepted }
        end
      }
      dofile("mouse-profiles.lua")(bind, function(window) return window == main end, mice)
      local function save(record)
        local file = assert(io.open(os.getenv("XDG_STATE_HOME") .. "/omarchy-runelite-pip/mouse-profiles", "w"))
        file:write(record)
        file:close()
      end
      local function press(button, key)
        events = {}
        local result = callbacks["mouse:" .. button]()
        assert(result.ok == (key ~= nil))
        assert(table.concat(events, ",") == (key and "down " .. key .. ",up " .. key or ""))
      end
      focused = main
      press(275)
      save(arg[1])
      press(275, "e")
      press(276, "F5")
      events, accepted = {}, false
      assert(not callbacks["mouse:275"]().ok and table.concat(events) == "down e")
      accepted = true
      focused = {}
      press(275)
      focused = main
      save(arg[2])
      press(275, "Shift_L")
      press(276, "space")
      save(arg[3])
      press(275, "Escape")
      press(276, "9")
      save(arg[4])
      press(275)
      press(276)
      for i = 5, 4 + ${malformed.length} do
        save(arg[i])
        press(275)
        press(276)
      end
      local symbols = { Space = "space", Shift = "Shift_L", Ctrl = "Control_L" }
      for i = 5 + ${malformed.length}, #arg do
        save(arg[i])
        local name = arg[i]:match("^v1 0 (%w+) ")
        press(275, symbols[name] or (#name == 1 and name:lower() or name))
      end
    `,
  });
  if (run.error?.code === 'ENOENT') return t.skip('Lua is required for the Hyprland binding test');
  assert.equal(run.status, 0, String(run.error || run.stderr));
});
