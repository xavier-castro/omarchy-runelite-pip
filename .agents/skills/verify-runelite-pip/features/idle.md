# Idle highlight

The player sees a yellow border when RuneLite reports idle.

## Sub-features

- `alert` highlights the card.
- `reset` clears the highlight on focus or close.

## How to get to it (user POV)

Enable RuneLite Idle Notifier and tray notifications. Switch away before an animation or interaction ends.

## Driving it with RuneLite

Preconditions: Use an authorized logged-in test client. Check `command -v dbus-monitor`.

- Observe the normal border. Wait for the real “You are now idle!” notification and capture the yellow border. Repeat for each enabled alert type.
- Click the card, switch away again and confirm the normal border. Repeat the alert, close the test client and verify the layer disappears with `hyprctl -j layers`. Reopen and check that the next preview starts clear.

## Gotchas

A focused client can suppress the notification. A missing notification leaves the journey unverified. Never record the session bus.
