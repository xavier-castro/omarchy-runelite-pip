# OSRS Status

The player checks timers and vitals without returning to the game.

## Sub-features

- `details` shows the hourly sapling estimate and herb patches.
- `launch` focuses RuneLite or opens Bolt.
- `refresh` reloads the latest export and configured live feed.

## How to get to it (user POV)

Left-click the bar widget to toggle details. Right-click it to refresh. Middle-click to return to RuneLite or Bolt.

## Driving it with Omarchy

Preconditions: Use the [widget setup](../../../../README.md) with a test character, Character Snapshot and a configured route. Confirm the widget with `omarchy plugin list | grep runelite-pip`.

- Open details and compare the rows with the latest export. Expect only the configured herb patches. Check the sprout, countdown and current vitals share one pill. Hover to see maximum points. Click again to close. Reopen and click outside to dismiss.
- Compare the estimated batch with the [market rules](../../../../README.md#seed-to-sapling-estimates). Expect fresh buy and sell quotes, net profit after pots and tax, and a batch of exactly 200 on every trade. Check the unavailable state separately when offline.
- Record the intended game address with `hyprctl -j activewindow | jq .address`. Switch away and middle-click the pill. Verify the same active address. Repeat with only Bolt open, then with neither open. Expect the existing Bolt window and a new launcher respectively.
- After a changed export, right-click and reopen. Confirm the changed estimate. Check that an incomplete route prevents the ready highlight.
- With the live feed enabled, compare HP and Prayer before and after logout. With snapshot vitals, check the 90-second expiry separately.

## Gotchas

Refresh cannot force an export. Missing feeds, absent characters and stale data cannot prove the healthy path.
