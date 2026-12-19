const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Model.js is a QML library (".pragma library"); run it as-is in a VM context.
const source = fs.readFileSync(`${__dirname}/../Model.js`, 'utf8').replace(/^\.pragma library\s*$/m, '');
const context = vm.createContext({});
vm.runInContext(source, context);
const Model = context;

const client = (props) => ({
  address: '0x1', mapped: true, class: 'firefox', initialClass: 'firefox',
  contentType: 'none', focusHistoryID: 3, workspace: { id: 1, name: '1' }, size: [1920, 1080], ...props,
});
const monitor = (active, special = 0) => ({
  activeWorkspace: { id: active, name: String(active) },
  specialWorkspace: { id: special, name: special ? `special:s${special}` : '' },
});

const RL = 'net-runelite-client-RuneLite';
const rl = (props) => client({ class: RL, initialClass: RL, title: 'RuneLite - Cncko', ...props });

test('the RuneLite game frame is a game, logged in or not', () => {
  assert.equal(Model.isGame(rl({})), true);
  assert.equal(Model.isGame(rl({ title: 'RuneLite' })), true);
});

test('the companion development launcher contributes only its game frame', () => {
  const cls = 'com-runelitepip-companion-PipCompanionDev';
  assert.equal(Model.isGame(rl({ class: cls, initialClass: cls })), true);
  assert.equal(Model.isGame(rl({ class: cls, title: 'Loot Tracker' })), false);
});

test('the initial class is used when the class is empty', () => {
  assert.equal(Model.isGame(rl({ class: '' })), true);
});

test('a plain RuneLite class from other packagings is a game', () => {
  for (const cls of ['RuneLite', 'runelite'])
    assert.equal(Model.isGame(rl({ class: cls, initialClass: cls })), true, cls);
});

test('other RuneLite windows (dialogs, splash, launcher) are ignored', () => {
  for (const title of ['RuneLite Launcher', 'Notes', '', 'Loot Tracker', 'RuneLite -'])
    assert.equal(Model.isGame(rl({ title })), false, title);
  assert.equal(Model.isGame(rl({ class: 'net-runelite-launcher-Launcher', initialClass: 'net-runelite-launcher-Launcher' })), false);
});

test('non-RuneLite windows are ignored, even with a RuneLite-looking title or game content', () => {
  assert.equal(Model.isGame(client({ title: 'RuneLite - Cncko' })), false);
  assert.equal(Model.isGame(client({ class: 'brave-runekeeper.xvvr.chatgpt.site__-Default', title: 'RuneLite' })), false);
  assert.equal(Model.isGame(client({ class: 'steam_app_730', contentType: 'game', title: 'RuneLite' })), false);
  assert.equal(Model.isGame(client({ class: 'my-net-runelite-client-RuneLite', title: 'RuneLite' })), false);
});

test('an unmapped RuneLite window is ignored', () => {
  assert.equal(Model.isGame(rl({ mapped: false })), false);
});

test('pickGame takes the most recently focused RuneLite client (lowest focusHistoryID)', () => {
  const picked = Model.pickGame([
    rl({ address: '0xa', focusHistoryID: 4 }),
    rl({ address: '0xb', focusHistoryID: 1 }),
    client({ address: '0xc', focusHistoryID: 0 }),
  ]);
  assert.equal(picked.address, '0xb');
});

test('pickGame returns null with no RuneLite', () => {
  assert.equal(Model.pickGame([client({})]), null);
  assert.equal(Model.pickGame([]), null);
  assert.equal(Model.pickGame(null), null);
});

test('pickLauncher takes the most recently focused mapped Bolt window', () => {
  const bolt = (props) => client({ class: 'BoltLauncher', initialClass: 'BoltLauncher', title: 'Bolt Launcher', ...props });
  const picked = Model.pickLauncher([
    bolt({ address: '0xa', focusHistoryID: 5 }),
    bolt({ address: '0xb', focusHistoryID: 2 }),
    bolt({ address: '0xc', focusHistoryID: 0, mapped: false }),
    rl({ address: '0xd', focusHistoryID: 1 }),
  ]);
  assert.equal(picked.address, '0xb');
  assert.equal(Model.pickLauncher([rl({}), client({})]), null);
});

test('hidden when the game workspace is active on any monitor', () => {
  const game = rl({ workspace: { id: 5, name: '5' } });
  assert.equal(Model.shouldShow(game, [monitor(1), monitor(5)]), false);
});

test('shown when the game is on a workspace no monitor displays', () => {
  const game = rl({ workspace: { id: 5, name: '5' } });
  assert.equal(Model.shouldShow(game, [monitor(1), monitor(2)]), true);
});

test('a game on a special workspace is hidden while that special workspace is shown', () => {
  const game = rl({ workspace: { id: -98, name: 'special:scratchpad' } });
  assert.equal(Model.shouldShow(game, [monitor(1, -98)]), false);
  assert.equal(Model.shouldShow(game, [monitor(1, 0)]), true);
});

test('the PiP monitor is always the built-in laptop panel, never an external one', () => {
  const mons = [{ name: 'DP-1', focused: true }, { name: 'eDP-1', focused: false }];
  assert.equal(Model.pipMonitorName(mons), 'eDP-1');
  assert.equal(Model.pipMonitorName([{ name: 'HDMI-A-1' }, { name: 'LVDS-1' }]), 'LVDS-1');
  assert.equal(Model.pipMonitorName([{ name: 'DSI-1' }]), 'DSI-1');
});

test('no laptop panel (lid shut or desktop) means no PiP monitor', () => {
  assert.equal(Model.pipMonitorName([{ name: 'DP-1', focused: true }, { name: 'HDMI-A-1' }]), '');
  assert.equal(Model.pipMonitorName([{ name: 'eDP-1', disabled: true }, { name: 'DP-1' }]), '');
  assert.equal(Model.pipMonitorName([]), '');
  assert.equal(Model.pipMonitorName(null), '');
});

test('no game means nothing is shown', () => {
  assert.equal(Model.shouldShow(null, [monitor(1)]), false);
});

test('pipSize is 30% of the screen width with the game aspect', () => {
  const size = Model.pipSize(2560, 1440, [1920, 1080]);
  assert.equal(size.width, Math.round(2560 * 0.3));
  assert.equal(size.height, Math.round(size.width * 1080 / 1920));
});

test('pipSize falls back to 16:9 and caps very tall games', () => {
  assert.equal(Model.pipSize(1000, 1000, null).height, Math.round(300 * 9 / 16));
  assert.ok(Model.pipSize(1000, 1000, [100, 1000]).height <= 400);
});

test('only a valid address can be focused', () => {
  assert.equal(Model.focusCommand('0x55ab1941fe90'), 'hl.dsp.focus({ window = "address:0x55ab1941fe90" })');
  assert.equal(Model.focusCommand('55ab'), 'hl.dsp.focus({ window = "address:0x55ab" })');
  assert.equal(Model.focusCommand('x"}) os.exit()'), '');
});

// Placement: moving, resizing and remembering the PiP.
const SW = 1920, SH = 1080, GAME = [1920, 1080];
const inside = (r) => r.x >= 0 && r.y >= 0 && r.x + r.width <= SW && r.y + r.height <= SH;

test('moveRect follows the pointer and keeps the whole PiP on screen', () => {
  const rect = { x: 1000, y: 500, width: 400, height: 225 };
  assert.deepEqual({ ...Model.moveRect(rect, -30, 20, SW, SH) }, { x: 970, y: 520, width: 400, height: 225 });
  const far = Model.moveRect(rect, 5000, 5000, SW, SH);
  assert.equal(far.x, SW - 400);
  assert.equal(far.y, SH - 225);
  const back = Model.moveRect(rect, -5000, -5000, SW, SH);
  assert.equal(back.x, 0);
  assert.equal(back.y, 0);
});

test('clampWidth holds the width between 15% and 60% of the screen', () => {
  assert.equal(Model.clampWidth(10, SW, SH, 16 / 9), Math.round(SW * 0.15));
  assert.equal(Model.clampWidth(SW, SW, SH, 16 / 9), Math.round(SW * 0.6));
  assert.equal(Model.clampWidth(800, SW, SH, 16 / 9), 800);
});

test('clampWidth never lets a tall game outgrow the screen height', () => {
  const width = Model.clampWidth(SW, SW, SH, 0.5);
  assert.ok(width / 0.5 <= SH);
});

test('a width-limited tall game never ends up taller than the screen, whatever the rounding', () => {
  for (const [sw, sh, aspect] of [[1920, 1080, 1080 / 1920], [1366, 768, 0.5625], [2560, 1440, 0.4]]) {
    const rect = Model.place(0, 0, 99999, sw, sh, aspect);
    assert.ok(rect.height <= sh, `${sw}x${sh} ${aspect}: ${rect.height}`);
    assert.ok(rect.width <= sw);
  }
});

test('resizeRect keeps the aspect ratio and the corner opposite the handle fixed', () => {
  const rect = { x: 1400, y: 700, width: 400, height: 225 };
  const grown = Model.resizeRect(rect, 600, false, false, SW, SH, 16 / 9);
  assert.equal(grown.width, 600);
  assert.ok(Math.abs(grown.width / grown.height - 16 / 9) < 0.02);
  assert.equal(grown.x + grown.width, 1800);
  assert.equal(grown.y + grown.height, 925);
  const roomy = { x: 800, y: 300, width: 400, height: 225 };
  const fromLeft = Model.resizeRect(roomy, 600, true, true, SW, SH, 16 / 9);
  assert.equal(fromLeft.x, 800);
  assert.equal(fromLeft.y, 300);
});

test('resizeRect clamps the size and stays on screen', () => {
  const rect = { x: 1400, y: 700, width: 400, height: 225 };
  assert.equal(Model.resizeRect(rect, 5000, false, false, SW, SH, 16 / 9).width, Math.round(SW * 0.6));
  assert.equal(Model.resizeRect(rect, 1, false, false, SW, SH, 16 / 9).width, Math.round(SW * 0.15));
  const edge = { x: SW - 400, y: SH - 225, width: 400, height: 225 };
  assert.ok(inside(Model.resizeRect(edge, 700, true, true, SW, SH, 16 / 9)));
});

test('scrollWidth steps about 10% per wheel notch, up on scroll up', () => {
  assert.ok(Math.abs(Model.scrollWidth(400, 120) - 440) < 1);
  assert.ok(Math.abs(Model.scrollWidth(440, -120) - 400) < 1);
  assert.equal(Model.scrollWidth(400, 0), 400);
});

test('the resize handle sits on the corner nearest the screen centre', () => {
  const at = (x, y) => ({ ...Model.handleCorner({ x, y, width: 400, height: 225 }, SW, SH) });
  assert.deepEqual(at(SW - 400, SH - 225), { right: false, bottom: false });
  assert.deepEqual(at(0, 0), { right: true, bottom: true });
  assert.deepEqual(at(0, SH - 225), { right: true, bottom: false });
  assert.deepEqual(at(SW - 400, 0), { right: false, bottom: true });
});

test('the default placement is bottom-right inside the margins', () => {
  const rect = Model.defaultRect(SW, SH, GAME, { right: 20, bottom: 30 });
  const size = Model.pipSize(SW, SH, GAME);
  assert.equal(rect.width, size.width);
  assert.ok(Math.abs(rect.height - size.height) <= 1);
  assert.equal(rect.x, SW - rect.width - 20);
  assert.equal(rect.y, SH - rect.height - 30);
});

test('fractions convert to pixels and back', () => {
  const rect = { x: 960, y: 270, width: 576, height: 324 };
  const state = Model.toFractions(rect, SW, SH);
  assert.deepEqual({ ...state }, { x: 0.5, y: 0.25, width: 0.3 });
  assert.deepEqual({ ...Model.fromFractions(state, SW, SH, GAME) }, rect);
});

test('a stored placement scales with the screen and stays on screen', () => {
  const state = { x: 0.5, y: 0.25, width: 0.3 };
  const small = Model.fromFractions(state, 1280, 720, GAME);
  assert.equal(small.width, Math.round(1280 * 0.3));
  assert.ok(small.x + small.width <= 1280 && small.y + small.height <= 720);
  const edge = Model.fromFractions({ x: 1, y: 1, width: 0.3 }, SW, SH, GAME);
  assert.ok(inside(edge));
});

test('parseState reads good state and clamps out-of-range numbers', () => {
  assert.deepEqual({ ...Model.parseState('{"x":0.5,"y":0.25,"width":0.3}') }, { x: 0.5, y: 0.25, width: 0.3 });
  assert.deepEqual({ ...Model.parseState('{"x":-2,"y":9,"width":5}') }, { x: 0, y: 1, width: 0.6 });
  assert.deepEqual({ ...Model.parseState('{"x":0,"y":0,"width":0.01}') }, { x: 0, y: 0, width: 0.15 });
});

test('bad stored state falls back to the default (null)', () => {
  for (const text of ['', 'not json', 'null', '[]', '3', '{}', '{"x":0.5,"y":0.5}', '{"x":"a","y":0,"width":0.3}',
    '{"x":null,"y":0,"width":0.3}', '{"x":1e999,"y":0,"width":0.3}', undefined, null])
    assert.equal(Model.parseState(text), null, String(text));
});

const notice = (props) => ({ appName: 'notify-send', summary: 'RuneLite - Cncko', body: 'You are now idle!', ...props });

const kind = (props) => Model.readNotice(notice(props))?.kind ?? null;

test('RuneLite\'s idle notification is an idle notice', () => {
  assert.equal(kind({}), 'idle');
  assert.equal(kind({ summary: 'RuneLite' }), 'idle');
  assert.equal(kind({ body: '[Cncko] is now idle!' }), 'idle');
  assert.equal(kind({ appName: 'RuneLite', summary: '' }), 'idle');
});

test('idle logout, Power surge and low absorption notices are read with the absorption threshold', () => {
  assert.equal(kind({ body: 'You are about to log out from idling too long!' }), 'logout');
  assert.equal(kind({ body: 'A power-up has spawned: Power surge' }), 'surge');
  assert.deepEqual({ ...Model.readNotice(notice({ body: 'Absorption points below: 50' })) },
    { kind: 'absorption', threshold: 50 });
  assert.equal(Model.readNotice(notice({ body: 'Absorption points below: 200' })).threshold, 200);
});

test('other RuneLite notifications and other apps are not read', () => {
  for (const body of ['You have stopped moving!', 'Your hitpoints are low', 'Your Prayer level is low',
    'A power-up has spawned: Zapper', 'A power-up has spawned: Recurrent damage', 'Absorption points below:', ''])
    assert.equal(kind({ body }), null, body);
  assert.equal(kind({ summary: 'Firefox' }), null);
  assert.equal(kind({ summary: 'Not RuneLite' }), null);
  assert.equal(kind({ appName: 'Slack', summary: 'Alice', body: 'A power-up has spawned: Power surge' }), null);
  for (const value of [null, undefined, {}])
    assert.equal(Model.readNotice(value), null);
});

test('a new notice keeps the others and records its arrival', () => {
  const idle = Model.addNotice({}, { kind: 'idle' }, 1000);
  const low = Model.addNotice(idle, { kind: 'absorption', threshold: 50 }, 2000);
  assert.deepEqual({ ...idle }, { idle: 1000 });
  assert.deepEqual({ ...low }, { idle: 1000, absorption: 2000, threshold: 50 });
  assert.deepEqual({ ...Model.addNotice(low, { kind: 'idle' }, 3000) }, { idle: 3000, absorption: 2000, threshold: 50 });
});

test('the title tells a logged-in client from the login screen', () => {
  const game = client({ class: 'net-runelite-client-RuneLite', title: 'RuneLite - Cncko' });
  assert.equal(Model.isLoggedIn(game), true);
  assert.equal(Model.isLoggedIn({ ...game, title: 'RuneLite' }), false);
  assert.equal(Model.isLoggedIn(null), false);
});

// What `dbus-monitor` prints for one Notify call, as lines.
const notifyCall = (app, summary, body, extra = []) => [
  'method call time=1797565299.568922 sender=:1.4443 -> destination=:1.4094 serial=9 path=/org/freedesktop/Notifications; interface=org.freedesktop.Notifications; member=Notify',
  `   string "${app}"`,
  '   uint32 0',
  '   string ""',
  `   string "${summary}"`,
  `   string "${body}"`,
  '   array [',
  ...extra,
  '   ]',
  '   array [',
  '      dict entry(',
  '         string "urgency"',
  '         variant             byte 1',
  '      )',
  '   ]',
  '   int32 -1',
];

const readNotices = (lines) => {
  const parser = Model.createNoticeParser();
  return lines.map((line) => parser.feed(line)).filter(Boolean).map((n) => ({ ...n }));
};

test('the parser reads app, icon, summary and body from a Notify call', () => {
  assert.deepEqual(readNotices(notifyCall('notify-send', 'RuneLite - Cncko', 'You are now idle!')),
    [{ appName: 'notify-send', icon: '', summary: 'RuneLite - Cncko', body: 'You are now idle!' }]);
});

test('the parser ignores hint strings after the body and reads each call once', () => {
  const found = readNotices([
    ...notifyCall('notify-send', 'RuneLite', 'You are now idle!'),
    'signal time=1.5 sender=org.freedesktop.DBus -> destination=:1.1 serial=1 path=/org/freedesktop/DBus; interface=org.freedesktop.DBus; member=NameAcquired',
    '   string ":1.4442"',
    ...notifyCall('Slack', 'Alice', 'lunch?', ['      string "default"', '      string "Open"']),
  ]);
  assert.deepEqual(found.map((n) => n.body), ['You are now idle!', 'lunch?']);
  assert.deepEqual(found.map((n) => Model.readNotice(n)?.kind ?? null), ['idle', null]);
});

test('the parser takes no strings outside a Notify call and drops a split string', () => {
  assert.deepEqual(readNotices(['   string "a"', '   string "b"', '   string "c"', '   string "d"']), []);
  const split = notifyCall('notify-send', 'RuneLite', 'You are now idle!');
  split[5] = '   string "You are now';
  split.splice(6, 0, 'idle!"');
  assert.deepEqual(readNotices(split), []);
});
