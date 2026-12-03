# RuneLite PiP

An Omarchy shell plugin that keeps an eye on your RuneLite client. When RuneLite is running and you switch to another workspace, a small live picture of it appears on your laptop's built-in screen, bottom-right by default. When RuneLite's workspace is visible again, the picture goes away. Click it to focus RuneLite, which also takes you to its workspace.

Forked from [ricardofelixb/omarchy-game-pip](https://github.com/ricardofelixb/omarchy-game-pip), which does the same for Steam games.

There is no bar icon, no settings and nothing to set up.

## Install

```bash
omarchy plugin add https://github.com/xavier-castro/omarchy-runelite-pip --enable
omarchy restart shell
```

Services mount when the shell starts, so restart it once after enabling.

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
- Hyprland must be configured in Lua (the plugin dispatches `hl.dsp.*` calls).

## Development

```bash
node --test test/
omarchy plugin validate .
```

The detection, visibility, placement and clamping rules live in `Model.js` as pure functions; `Service.qml` wires them to Hyprland and `PipWindow.qml` draws the picture.

## License

MIT
