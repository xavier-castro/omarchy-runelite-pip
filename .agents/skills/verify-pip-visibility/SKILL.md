---
name: verify-pip-visibility
description: Exhaustively check RuneLite PiP workspace visibility and built-in panel selection after changes to Model.js or its inputs in Service.qml.
---

# Check PiP visibility

An existing game with a known workspace should request PiP exactly when no display shows that workspace. The display target must be the first enabled built-in panel, or empty if none exists. A regression can expose gameplay on a projector or hide the preview when the user switches away.

## Run

From the repository root, use Node 26.13.1 with no packages.

```sh
node .agents/skills/verify-pip-visibility/scripts/check.mjs
```

The [checker](scripts/check.mjs) evaluates the real QML library in Node's VM after removing its pragma. It compares both decisions with a set of visible workspace IDs and an explicit list of laptop panels. Exit 1 with a JSON witness means at least one decision differs.

## Bounds

- Enumerate every ordered selection of zero through three distinct outputs from eDP-1, LVDS-1, DSI-1, DP-1, and HDMI-A-1.
- Each output is disabled with no workspace data, or enabled with active ID 1 or 2 and special ID 0, -2, or -3. Zero means closed. Every enabled output gets a turn as the focused one. Repeated workspace IDs are allowed.
- Check no game, a missing workspace, and each of the four nonzero IDs. Unknown location suppresses PiP.

This finite check covers 328,296 states. It excludes event order, client selection, arbitrary names and IDs, stale compositor data, QML bindings and capture. Use [live verification](../verify-runelite-pip/SKILL.md) for rendering.

## Investigate and maintain

Read the first witness against the [documented behavior](../../../README.md). For example, if special workspace -2 is on screen and the game lives there, requesting PiP duplicates the game. Check whether Hyprland can emit the inputs and whether the specification still holds. Keep a real failure and add its witness to `test/model.test.js`. Change the oracle only for an intended rule change.

To test sensitivity, copy `Model.js` to a scratch directory. Remove the special-workspace match in the copy. Pass its path as the checker's only argument and expect a visible special workspace to fail. Restore the copy, remove the internal-panel filter, and expect an external target to fail. Delete the scratch copy and repeat the normal command.

Last synced at `161ffec07f486a7b7a21f1612da973a9c6fa2686`. Review `git diff 161ffec07f486a7b7a21f1612da973a9c6fa2686 -- Model.js Service.qml` for changes to `isOnScreen`, `shouldShow`, `isInternal`, `pipMonitorName`, or their inputs in `hyprMonitors` and `game`. Reconcile the bounds and rerun the failure checks before advancing the sync commit.
