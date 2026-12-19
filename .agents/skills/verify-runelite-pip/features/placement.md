# Focus and placement

The player can return to RuneLite or change the picture without interacting with the game.

## Sub-features

- `focus` returns to the game.
- `move`, `grip` and `wheel` update saved placement.

## How to get to it (user POV)

Switch away from RuneLite. Use the card body, its hover handle, or the scroll wheel.

## Driving it with Hyprland

Preconditions: Use a disposable session with a visible PiP. Record the game's address with `hyprctl -j activewindow | jq .address` before switching away.

- Click the body without dragging. The active address must match the game and the layer must disappear. Repeat with a stationary click on the handle.
- Switch away again. Drag the body past six pixels. Drag the handle toward the center. Scroll up and down over the card. Verify each gesture changes the rectangle without focusing the client or moving the card off screen.
- After each release or wheel pause, inspect `jq . "${XDG_STATE_HOME:-$HOME/.local/state}/omarchy-runelite-pip/state.json"` for updated x, y and width fractions. Run `omarchy restart shell` and compare the restored position and aspect with the screenshot.

## Gotchas

The wheel saves after 400 ms. The layer spans the panel, so its size cannot prove the card dimensions.
