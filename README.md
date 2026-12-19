# RuneLite PiP

An Omarchy shell plugin that keeps an eye on your RuneLite client. When RuneLite is running and you switch to another workspace, a small live picture of it appears on your laptop's built-in screen, bottom-right by default. When RuneLite's workspace is visible again, the picture goes away. Click it to focus RuneLite, which also takes you to its workspace.

Forked from [ricardofelixb/omarchy-game-pip](https://github.com/ricardofelixb/omarchy-game-pip), which does the same for Steam games.

The PiP works without configuration. Its border turns yellow when RuneLite's Idle Notifier reports your character idle. An optional **OSRS Status** bar widget shows at most two readings in one pill, picking what matters now: Nightmare Zone absorption, combat Hitpoints and Prayer, an idle or logout countdown, ready herbs, dailies, or a new top sapling trade. Click it for Player, Timers and Saplings details.

## Install

```bash
omarchy plugin add https://github.com/xavier-castro/omarchy-runelite-pip --enable
omarchy restart shell
```

Services mount when the shell starts, so restart it once after enabling.

## Idle highlight

When your character goes idle, the PiP's border turns yellow, so you can tell from another workspace that it stopped. It uses RuneLite's own **Idle Notifier** plugin, which reports idleness as a desktop notification (`You are now idle!`).

- Keep **Idle Notifier** enabled with its *Animation Idle* or *Interaction Idle* alerts on, and RuneLite's **Tray notifications** on (the default). RuneLite only notifies while its window is unfocused, which is when the PiP is useful. Each alert also shows as a normal desktop notification.
- The border goes back to normal when RuneLite is focused again (clicking the PiP does it) or RuneLite closes. RuneLite sends no "no longer idle" message, so the highlight stays until you return.
- While RuneLite is open, the service watches desktop notifications with `dbus-monitor`. It reads each one in memory and keeps only RuneLite's idle, idle logout, low absorption and Power surge messages; nothing is stored or logged.

## OSRS Status bar widget

Install **Character Snapshot** from RuneLite's Plugin Hub and keep RuneLite's **Time Tracking** enabled. In Character Snapshot, enable **Vitals**, **Skills**, and **Farming and birdhouse timers**, plus the location, inventory and dailies sections for Nightmare Zone and daily readings. Log in and wait for its first local export. The shortest save interval is 30 seconds. HP, Prayer, location and inventory readings clear when the export is 90 seconds old. [Character Snapshot export schema](https://github.com/Oveduumnakal/runelite-character-snapshot/blob/main/SCHEMA.md)

Add the widget and set your character's absolute snapshot path. Use the exact `patch` names from the export's `timers.farming` list for your route.

```bash
omarchy bar put xavier-castro.runelite-pip --section right
omarchy bar set xavier-castro.runelite-pip snapshotPath "/home/you/.runelite/osrs-companion/your_character.json"
omarchy bar set xavier-castro.runelite-pip herbPatches '["Catherby herb", "Ardougne herb"]' --json
```

### What the pill shows

The pill shows up to two readings, highest priority first. With nothing to report it dims to a small gem.

1. 󰞀 Low absorption. The Nightmare Zone plugin's `Absorption points below: 50` warning shows as `<50`, its threshold, since the warning gives no exact count. With the companion below, the exact count shows instead. The pill turns red.
2. 󰍃 Logout countdown, in the last minute before an idle logout. Idle Notifier's `You are about to log out from idling too long!` warning counts down from about 20 seconds. It replaces every other reading and turns the pill red.
3. 󱐋 Power surge, for 30 seconds after `A power-up has spawned: Power surge`. It marks a drop, not a pickup still on the ground.
4. 󰞀 Absorption points and 󰂓 absorption doses carried, inside Nightmare Zone. Doses come from the inventory export, so zero doses shows `0` and a missing inventory shows nothing. Absorption keeps 1 HP quiet.
5. 󰋑 Hitpoints and 󰕹 Prayer in combat. Without the companion below, missing HP or an active prayer counts as combat. Prayer shows only while you pray when the live feed reports it.
6. 󰏦 Time since Idle Notifier's `You are now idle!`, with a ring filling toward the five-minute idle logout. It shows alone.
7. 󰹦 Herbs ready or under five minutes away, 󰆼 a new top sapling trade for 30 seconds when a refresh with the popup closed finds one, and 󰃯 the number of claimable dailies.

Notices last until you focus RuneLite, log out or close it. Hover for herb status and full HP and Prayer readings.

- Left-click for details. **Player** lists HP, Prayer, absorption, doses, Power surge, idle time and the logout countdown when known. **Timers** lists the herb route, each patch, claimable dailies and the time to the 00:00 UTC daily reset. An export from before the last reset shows every unlocked daily as claimable again. **Saplings** lists the top three sapling trades.
- Middle-click to focus the RuneLite client you played last. If no game is open, the widget focuses Bolt or runs `bolt`. Select RuneLite in Bolt to launch the game.
- Right-click to reread the latest export, request live vitals if configured and refresh market prices when available. This does not force a new RuneLite export.

The herb countdown continues after logout. A route patch that is unknown, empty, diseased, or dead marks the route for a check in **Timers**.

### Live companion context

An optional RuneLite companion plugin can add exact absorption, combat state and input idle time. The widget reads `$XDG_RUNTIME_DIR/runelite-pip-<pid>.json`, where `<pid>` is the RuneLite process Hyprland reports. The companion replaces the file atomically with one JSON object per game tick:

```json
{ "version": 1, "tickTs": 1797565299568, "combat": false, "idleMs": 134000, "logoutMs": 166000,
  "nmz": false, "absorption": null, "doses": null, "surgeAt": null }
```

`tickTs` and `surgeAt` are epoch milliseconds. `idleMs` is the time since your last input. `logoutMs` is the time left before an idle logout, or `null` in combat. `absorption` runs from 0 to 1000 and `doses` from 0 to 112, each `null` when unknown. An update older than five seconds, or with any field out of range, is ignored, and the widget falls back to the snapshot and notices. It opens no port.

### Seed to sapling estimates

The popup lists up to three seed and sapling trades with each one's buy and sell price, batch size, and net profit per sapling and per batch. Mainstream training trees (maple, yew, magic, papaya, palm, dragonfruit, calquat and mahogany) rank ahead of the other varieties, then by batch profit. Prices come from the [OSRS Wiki real-time prices API](https://prices.runescape.wiki/) through `curl` on open, right-click, and every minute while the popup stays open. The list stays up during a refresh. It requests the last complete hour by timestamp, allowing five minutes for publication. It sends no character data.

- For the seed and filled pot, budget the higher of the latest instant-buy price and the hourly average. For the sapling, use the lower of the latest instant-sell price and the hourly average. Subtract the 2% Grand Exchange tax, rounded down and capped at 5 million gp per item.
- If a newer trade on the other side of the exchange suggests a higher cost or a lower sale price, use that more conservative price.
- Require at least 25 units of each seed and sapling on each side of the market last hour to filter out thinly traded pairs.
- Estimate the batch as a fifth of the smallest of last hour's instant seed buys, instant sapling sells and filled pot buys, at most 200. Reduce it for any purchases already made during your buy limit period.
- Skip missing prices, trades more than 30 minutes old and hourly buckets that started more than 135 minutes ago. Show only a positive margin.

This assumes free watering and one sapling per seed. Recent trade volume gives a rough guide to turnover. Offers may take longer than an hour to fill.

### Live Hitpoints and Prayer

The widget automatically saves its snapshot path, herb route, and live-vitals port outside the plugin checkout in `~/.local/state/omarchy-runelite-pip/settings.json` (honoring `XDG_STATE_HOME`). If those keys disappear from the bar configuration, it restores them from this saved copy. Explicit bar settings always override saved values, including an empty route or `liveVitalsPort: 0`. Plugin updates leave this file intact.

Install **Custom Stat Layout** from RuneLite's Plugin Hub. Use the port shown in its sidebar, usually 5030.

```bash
omarchy bar set xavier-castro.runelite-pip liveVitalsPort 5030 --json
```

The widget reads the plugin's local feed every 250 ms while logged in. Hitpoints and Prayer disappear when the feed is unavailable, the client logs out, or RuneLite closes. They remain visible when RuneLite loses window focus. Character Snapshot supplies the herb timer. Set `liveVitalsPort` to `0` to return to snapshot-based readings. [Custom Stat Layout endpoint](https://github.com/RasmonT/custom-stat-layout#what-it-serves)

## Remove

```bash
omarchy plugin remove xavier-castro.runelite-pip
```

It asks for confirmation (pass `--yes` to skip it) and unloads the plugin from the running shell, so no restart is needed. The remembered position and size stay in `~/.local/state/omarchy-runelite-pip/`. Delete that folder to remove them too:

```bash
rm -rf "${XDG_STATE_HOME:-$HOME/.local/state}/omarchy-runelite-pip"
```

## How it works

- A window counts as RuneLite when its class is `net-runelite-client-RuneLite` (or a plain `RuneLite`) and its title is `RuneLite` or `RuneLite - <character>`. That covers the official launcher, the AUR package and Bolt. RuneLite's other windows (splash screen, dialogs, popped-out panels) share the class but not that title, so they are ignored. If you run several clients, the most recently focused one is shown.
- The picture shows only when RuneLite's workspace is not displayed on any monitor (a special workspace counts when it is currently shown).
- The live capture runs only while the picture is on screen, so nothing streams in the background.
- The picture only ever appears on the laptop's built-in panel (`eDP-*`, `LVDS-*` or `DSI-*`), never on an external monitor, even when the external one has focus. With no built-in panel connected (lid shut, or a desktop) there is no picture.
- The picture starts at 30% of the screen width (sized for a high-DPI laptop panel, which is small in logical pixels) and matches the client's aspect ratio. Its surface covers the monitor so dragging never reconfigures it, but its input region is only the picture, so it never blocks clicks elsewhere.
- Drag it with the left mouse button to move it anywhere on the screen. A click that moves less than about 6 pixels still focuses RuneLite.
- Resize it by dragging the small handle that appears on hover at the corner nearest the screen centre, or by scrolling over it (about 10% per step). The aspect ratio is kept and the width stays between 15% and 60% of the screen width. It always stays fully on screen.
- Position and size are remembered across shell restarts in `~/.local/state/omarchy-runelite-pip/state.json` (honoring `XDG_STATE_HOME`), stored as fractions of the screen so they survive a resolution change. A missing or invalid file falls back to the bottom-right default. Delete the file to reset.

## Limits

- View-only: clicks focus RuneLite, nothing is passed through to it.
- If RuneLite's "unfocused FPS" limit is on (GPU plugin), the picture follows that frame rate.
- The idle highlight needs `dbus-monitor` (part of D-Bus) and relies on RuneLite's notifications, so it is only as accurate as Idle Notifier.
- Hyprland must be configured in Lua (the plugin dispatches `hl.dsp.*` calls).

## Development

```bash
node --test test/
omarchy plugin validate .
omarchy agent look plugin .
```

The detection, visibility, placement, clamping and notice rules live in `Model.js` as pure functions; `Service.qml` wires them to Hyprland and `PipWindow.qml` draws the picture. `StatusModel.js` parses the snapshot and live context and picks the pill's readings, and `BarWidget.qml` draws them.

## License

MIT
