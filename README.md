# RuneLite PiP

An Omarchy shell plugin that keeps an eye on your RuneLite client. When RuneLite is running and you switch to another workspace, a small live picture of it appears on your laptop's built-in screen, bottom-right by default. When RuneLite's workspace is visible again, the picture goes away. Click it to focus RuneLite, which also takes you to its workspace.

Forked from [ricardofelixb/omarchy-game-pip](https://github.com/ricardofelixb/omarchy-game-pip), which does the same for Steam games.

The PiP works without configuration. Its border turns yellow when RuneLite's Idle Notifier reports your character idle. An optional **OSRS Status** bar widget shows herb and birdhouse countdowns, Hitpoints, and Prayer.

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
- While RuneLite is open, the service watches desktop notifications with `dbus-monitor`. It reads each one in memory and keeps only RuneLite's idle message; nothing is stored or logged.

## OSRS Status bar widget

Install **Character Snapshot** from RuneLite's Plugin Hub and keep RuneLite's **Time Tracking** enabled. In Character Snapshot, enable **Vitals**, **Skills**, and **Farming and birdhouse timers**. Log in and wait for its first local export. You can disable the other export categories for this widget. The shortest save interval is 30 seconds. HP and Prayer display the latest exported values and clear when the reading is 90 seconds old. [Character Snapshot export schema](https://github.com/Oveduumnakal/runelite-character-snapshot/blob/main/SCHEMA.md)

Add the widget and set your character's absolute snapshot path. Use the exact `patch` names from the export's `timers.farming` list for your route.

```bash
omarchy bar put xavier-castro.runelite-pip --section right
omarchy bar set xavier-castro.runelite-pip snapshotPath "/home/you/.runelite/osrs-companion/your_character.json"
omarchy bar set xavier-castro.runelite-pip herbPatches '["Catherby herb", "Ardougne herb"]' --json
```

Click the widget to see each herb patch and all four birdhouse locations. Both badges highlight when the last location is less than five minutes from ready, and stay highlighted when ready. Missing, empty, or unhealthy locations prevent the highlight. Birdhouses use all four Fossil Island locations automatically. The countdown uses the last estimated finish among the configured patches and continues after logout. **Check herbs** means one or more patches are unknown, empty, diseased, or dead. Estimates use the state RuneLite last saw when you visited each patch.

### Live Hitpoints and Prayer

The widget automatically saves its snapshot path, herb route, and live-vitals port outside the plugin checkout in `~/.local/state/omarchy-runelite-pip/settings.json` (honoring `XDG_STATE_HOME`). If those keys disappear from the bar configuration, it restores them from this saved copy. Explicit bar settings always override saved values, including an empty route or `liveVitalsPort: 0`. Plugin updates leave this file intact.

Right-click the status widget to reload the latest herb and birdhouse snapshot and immediately fetch live HP and Prayer when configured. This reads the latest available export; it does not force RuneLite to create a new snapshot.

Install **Custom Stat Layout** from RuneLite's Plugin Hub. Use the port shown in its sidebar, usually 5030.

```bash
omarchy bar set xavier-castro.runelite-pip liveVitalsPort 5030 --json
```

The widget reads the plugin's local feed every 250 ms while logged in. Hitpoints and Prayer badges hide when the feed is unavailable, the client logs out, or RuneLite closes. They remain visible when RuneLite loses window focus. Character Snapshot supplies the herb and birdhouse timers. Set `liveVitalsPort` to `0` to return to snapshot-based readings. [Custom Stat Layout endpoint](https://github.com/RasmonT/custom-stat-layout#what-it-serves)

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

The detection, visibility, placement and clamping rules live in `Model.js` as pure functions; `Service.qml` wires them to Hyprland and `PipWindow.qml` draws the picture.

## License

MIT
