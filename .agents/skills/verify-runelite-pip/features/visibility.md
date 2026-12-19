# Workspace visibility

The picture appears on the laptop when the game leaves view.

## Sub-features

- `away` displays the preview on the built-in panel alone.
- `return` hides it when the game is visible again.

## How to get to it (user POV)

Open RuneLite, switch to an empty workspace, then return to the game.

## Driving it with Hyprland

Preconditions: The doctor passes and no one else is using the desktop.

- Run `.agents/skills/verify-runelite-pip/scripts/visibility run`. Check that the game PID stays mapped to the original workspace throughout.
- Compare the three layer files. Expect an empty list, the laptop panel alone, then an empty list. Confirm the picture in the screenshot.
- On a second display, show the game's workspace there. Check `hyprctl -j monitors` and `hyprctl -j layers` for no `runelite-pip` layer. Repeat with a visible special workspace if configured.

## Gotchas

The automated run covers ordinary workspace switching. Special workspaces and moving the game to another monitor need separate checks. A closed lid can remove the laptop panel entirely.
