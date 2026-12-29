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
  assert.equal(mouse.KEYS.length, 53);
  assert.equal(new Set(mouse.KEYS).size, mouse.KEYS.length);
  const special = ['Shift', 'Ctrl', 'Alt', 'Space', 'Escape'];
  assert.deepEqual([...mouse.SPECIAL_KEYS], special);
  assert.deepEqual([...mouse.KEYS.slice(-special.length)], special);
  assert.equal((mouse.KEYS.length - special.length) % 12, 0);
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
  assert.equal(mouse.parse(mouse.serialize(mouse.assign(start, 'mouse4', 'Alt'))).profiles[0].mouse4, 'Alt');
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

function runHyprland(t, records, script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pip-mouse-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'omarchy-runelite-pip'));
  const run = spawnSync('lua', ['-', ...records], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, XDG_STATE_HOME: dir },
    input: `
      local mice, callbacks, releases, events = {}, {}, {}, {}
      local main, second, other = { address = "0xa1" }, { address = "0xb2" }, { address = "0xc3" }
      local focused, accepted = main, true
      local function bind(button, description, callback, options)
        assert(options.auto_consuming and options.device.list == mice)
        assert(not callbacks[button])
        callbacks[button] = callback
      end
      local on_focus
      hl = {
        on = function(name, callback) assert(name == "window.active") on_focus = callback end,
        get_active_window = function() return focused end,
        dsp = { send_key_state = function(event) return event end },
        dispatch = function(event)
          assert(event.mods == "")
          table.insert(events, event.state .. " " .. event.key .. (event.window and " " .. event.window or ""))
          return { ok = accepted }
        end
      }
      dofile("mouse-profiles.lua")(bind, function(window) return window == main or window == second end, mice)
      local function save(record)
        local file = assert(io.open(os.getenv("XDG_STATE_HOME") .. "/omarchy-runelite-pip/mouse-profiles", "w"))
        file:write(record)
        file:close()
      end
      local function down(button)
        local callback = callbacks["mouse:" .. button]
        local result = callback()
        if result.request_release then releases[button] = callback end
        return result
      end
      local function up(button)
        local callback = releases[button]
        releases[button] = nil
        if callback then return callback() end
      end
      local function expect(want)
        local got = table.concat(events, ",")
        events = {}
        assert(got == want, "expected '" .. want .. "', got '" .. got .. "'")
      end
      ${script}
      assert(next(releases) == nil, "a release is still pending")
    `,
  });
  if (run.error?.code === 'ENOENT') return t.skip('Lua is required for the Hyprland binding test');
  assert.equal(run.status, 0, String(run.error || run.stderr));
}

test('Hyprland binds only the given mice and checks focus and the current profile on every press', t => {
  const defaults = mouse.defaults();
  const records = [defaults, mouse.select(defaults, 2),
    mouse.assign(mouse.select(defaults, 3), 'mouse5', '9'), mouse.select(defaults, 4)];
  const allKeys = Array.from(mouse.KEYS, key => mouse.serialize(mouse.assign(defaults, 'mouse4', key)));
  runHyprland(t, [...records.map(mouse.serialize), ...malformed, ...allKeys], `
      local function click(button, key)
        assert(down(button).ok == (key ~= nil))
        up(button)
        expect(key and "down " .. key .. ",up " .. key or "")
      end
      click(275)
      save(arg[1])
      click(275, "e")
      click(276, "F5")
      accepted = false
      assert(not down(275).ok)
      expect("down e")
      accepted = true
      focused = other
      click(275)
      focused = main
      save(arg[2])
      click(275, "Shift_L")
      click(276, "space")
      save(arg[3])
      click(275, "Escape")
      click(276, "9")
      save(arg[4])
      click(275)
      click(276)
      for i = 5, 4 + ${malformed.length} do
        save(arg[i])
        click(275)
        click(276)
      end
      local symbols = { Space = "space", Shift = "Shift_L", Ctrl = "Control_L", Alt = "Alt_L" }
      for i = 5 + ${malformed.length}, #arg do
        save(arg[i])
        local name = arg[i]:match("^v1 0 (%w+) ")
        click(275, symbols[name] or (#name == 1 and name:lower() or name))
      end
  `);
});

test('Hyprland holds Shift, Ctrl and Alt until the side button comes up', t => {
  const pair = (mouse4, mouse5) => mouse.serialize(mouse.assign(mouse.assign(mouse.defaults(), 'mouse4', mouse4), 'mouse5', mouse5));
  const modifiers = [['Shift', 'Shift_L'], ['Ctrl', 'Control_L'], ['Alt', 'Alt_L']];
  const records = [
    ...modifiers.map(([name]) => pair(name, name)),
    ...modifiers.map(([name], i) => pair(name, modifiers[(i + 1) % 3][0])),
    pair('Shift', 'Space'), pair('Alt', 'Shift'), mouse.serialize(mouse.select(mouse.defaults(), 4)),
  ];
  runHyprland(t, records, `
      local symbols = { "Shift_L", "Control_L", "Alt_L" }
      local function hold(button)
        local result = down(button)
        assert(result.ok and result.request_release)
      end
      for i, key in ipairs(symbols) do
        save(arg[i])
        for _, button in ipairs({ 275, 276 }) do
          hold(button)
          expect("down " .. key)
          up(button)
          expect("up " .. key)
        end
        for _, order in ipairs({ { 275, 276 }, { 276, 275 } }) do
          hold(order[1])
          hold(order[2])
          expect("down " .. key)
          up(order[1])
          expect("")
          up(order[2])
          expect("up " .. key)
        end
        hold(275)
        hold(276)
        up(276)
        up(275)
        expect("down " .. key .. ",up " .. key)

        local next_key = symbols[i % 3 + 1]
        save(arg[3 + i])
        hold(275)
        hold(276)
        expect("down " .. key .. ",down " .. next_key)
        up(275)
        expect("up " .. key)
        up(276)
        expect("up " .. next_key)
      end

      save(arg[7])
      hold(275)
      local tap = down(276)
      assert(tap.ok and not tap.request_release)
      expect("down Shift_L,down space,up space")
      up(276)
      up(275)
      expect("up Shift_L")

      hold(275)
      save(arg[9])
      up(275)
      expect("down Shift_L,up Shift_L")
      save(arg[7])
      hold(275)
      save(arg[8])
      hold(276)
      expect("down Shift_L")
      up(275)
      expect("")
      hold(275)
      expect("down Alt_L")
      up(276)
      expect("up Shift_L")
      up(275)
      expect("up Alt_L")

      save(arg[1])
      hold(275)
      focused = other
      assert(not down(276).ok)
      up(276)
      up(275)
      expect("down Shift_L,up Shift_L address:0xa1")
      focused = nil
      assert(not down(275).ok)
      expect("")
      focused = main
      hold(275)
      focused = nil
      up(275)
      expect("down Shift_L,up Shift_L address:0xa1")
      focused = main
      hold(275)
      focused = second
      hold(276)
      up(275)
      up(276)
      expect("down Shift_L,up Shift_L address:0xa1")
      hold(276)
      focused = main
      up(276)
      expect("down Shift_L,up Shift_L address:0xb2")

      accepted = false
      local failed = down(275)
      assert(not failed.ok and not failed.request_release)
      up(275)
      expect("down Shift_L")
      accepted = true
      hold(275)
      accepted = false
      assert(not up(275).ok)
      accepted = true
      hold(275)
      up(275)
      expect("down Shift_L,up Shift_L,down Shift_L,up Shift_L")
  `);
});

test('XWayland holds survive other taps and release once on focus loss', t => {
  const pair = mouse.assign(mouse.assign(mouse.defaults(), 'mouse4', 'Ctrl'), 'mouse5', 'Space');
  runHyprland(t, [mouse.serialize(pair), mouse.serialize(mouse.assign(pair, 'mouse5', 'Ctrl'))], `
      main.xwayland = true
      io.popen = function(command, mode)
        assert(mode == "w")
        local key, action = command:match("mouse%-x11%.lua' ([%w_]+) (%w+)$")
        table.insert(events, action .. " " .. key)
        return { close = function() table.insert(events, "close " .. key) end }
      end
      save(arg[1])
      assert(down(275).request_release)
      expect("hold Control_L")
      assert(down(276).ok)
      expect("tap space,close space")
      on_focus(main)
      expect("")
      up(275)
      expect("close Control_L")

      save(arg[2])
      assert(down(275).request_release)
      assert(down(276).request_release)
      expect("hold Control_L")
      on_focus(other)
      expect("close Control_L")
      up(275)
      up(276)
      expect("")
      assert(down(276).request_release)
      on_focus(nil)
      up(276)
      expect("hold Control_L,close Control_L")
  `);
});
