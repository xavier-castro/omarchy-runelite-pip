# RuneLite PiP

An Omarchy shell plugin that keeps an eye on your RuneLite client. When RuneLite is running and you switch to another workspace, a small live picture of it appears on your laptop's built-in screen, bottom-right by default. When RuneLite's workspace is visible again, the picture goes away. Click it to focus RuneLite, which also takes you to its workspace.

Forked from [ricardofelixb/omarchy-game-pip](https://github.com/ricardofelixb/omarchy-game-pip), which does the same for Steam games.

The PiP works without configuration. Its border turns yellow when RuneLite's Idle Notifier reports your character idle. The optional **OSRS Status** pill shows an account status dot and up to two readings at a time. Click it for **Player**, **Timers**, **Farming**, **Saplings** and **Mouse**.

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
- While RuneLite is open, the service watches desktop notifications with `dbus-monitor`. It reads each one in memory and keeps only RuneLite's idle, idle logout, low absorption and Power surge messages. It stores the event times in memory and discards the text.

## OSRS Status bar widget

Install **Character Snapshot** from RuneLite's Plugin Hub and keep RuneLite's **Time Tracking** enabled. In Character Snapshot, enable **Vitals**, **Skills**, and **Farming and birdhouse timers**, plus the location and inventory sections for Nightmare Zone readings and the dailies section for daily rewards. Log in and wait for its first local export. The shortest save interval is 30 seconds. HP, Prayer, location and inventory readings clear when the export is 90 seconds old. [Character Snapshot export schema](https://github.com/Oveduumnakal/runelite-character-snapshot/blob/main/SCHEMA.md)

Add the widget and set your character's absolute snapshot path. Use the exact `patch` names from the export's `timers.farming` list for your route.

```bash
omarchy bar put xavier-castro.runelite-pip --section right
omarchy bar set xavier-castro.runelite-pip snapshotPath "/home/you/.runelite/osrs-companion/your_character.json"
omarchy bar set xavier-castro.runelite-pip herbPatches '["Catherby herb", "Ardougne herb"]' --json
```

Daily rewards stay hidden until you choose which ones to track. List them in the order you want, from `herbBoxes`, `battlestaves`, `pureEssence`, `randomRunes`, `sand`, `bowstrings`, `ogreArrows`, `bonemeal` and `dynamite`. Set `[]` to hide them again.

```bash
omarchy bar set xavier-castro.runelite-pip dailies '["herbBoxes", "battlestaves"]' --json
```

### Account status

A small dot at the start of the pill shows the account state. Hover over the pill to read it.

| Dot | State |
| --- | --- |
| Hollow, muted | Offline. RuneLite is closed or logged out. |
| Solid, muted | Online. Logging in alone does not confirm activity. |
| Green | Active. The companion detected an animation, a target, combat or a farming action within the last 5 ticks. |
| Amber | Idle, by the idle rule below. |
| Red | In combat, by the combat rule below. |

Without the [companion](#optional-live-companion), the dot is never green. A companion update older than five seconds leaves activity unconfirmed.

Hover over the dot or open **Player** to see when you plant seeds in patches or pots, water seedlings or plant saplings. The companion also recognizes raking, filling pots, composting, watering, curing plants and some harvesting animations. Clicks between repeats keep the label visible for up to five ticks after the last action. A seedling growing into a sapling on its own does not count.

### Alerts and readings

For Power Surge alerts in your usual client, enable **Nightmare Zone → Power surge notification** and RuneLite **Tray notifications**. Enable the absorption warning in **Nightmare Zone** and the idle and logout warnings in **Idle Notifier**. These desktop alerts normally arrive while RuneLite is unfocused. Focusing the client, logging out or closing it clears them.

| While playing | What appears |
| --- | --- |
| Nightmare Zone | The flask counts absorption doses in your inventory. The shield shows a low absorption warning such as `<50`, or exact points with the companion. |
| Power Surge drops | A bolt for 30 seconds after the drop. Low absorption keeps first place. The alert does not track pickups. |
| Combat | HP and Prayer, with a red border and aura. Low HP outside NMZ glows brighter. With only the standard feeds, missing HP or active prayer suggests combat outside NMZ. |
| Idle | A yellow border and glow show how long your character has been idle. The timer starts when Idle Notifier sends an alert or the companion detects three seconds without further activity after an action. The widget ignores earlier alerts when the companion reports new activity or input. The ring follows the client's timeout. Standing still before your first action stays quiet. |
| Logout approaching | A red countdown for the last minute with the companion, or about 20 seconds after Idle Notifier's warning. |
| Quiet | Herbs ready or due within five minutes, a new top sapling estimate for 30 seconds after a manual refresh, or the number of tracked dailies to claim. Otherwise only the status dot, with no pill background. |

Routine reminders stay in the popup during combat and Nightmare Zone. The herb countdown continues after logout.

- **Left-click** opens the relevant tab. **Player** shows current readings. **Timers** shows the herb route, patch states, tracked daily rewards and the 00:00 UTC reset. After reset, the widget assumes tracked rewards are available and flags old data until the next export. Scroll for longer lists. **Farming** recommends crops by patch and forecasts daily profit. **Saplings** ranks the top three trades.
- **Middle-click** focuses the last RuneLite client or opens Bolt.
- **Right-click** rereads the export and refreshes vitals and eligible market prices. It cannot force a RuneLite export.
- **Scroll** down for the next mouse profile or up for the previous one. The pill briefly shows the new name.

### Mouse profiles

Open **Mouse** in the popup to switch profiles. To change a binding, select **Mouse 4** or **Mouse 5** and click a key. **Reset** restores the selected profile's two original keys. Hover over the pill to see the current pair.

| Profile | Mouse 4 | Mouse 5 |
| --- | --- | --- |
| Default | E | F5 |
| Combat | F1 | F2 |
| Skilling | Shift | Space |
| Banking | Escape | Shift |
| Off | Normal | Normal |

Hold **Shift**, **Ctrl** or **Alt** on Mouse 4 or Mouse 5 to modify a click in RuneLite. For example, hold Mouse 4 in Skilling and left-click an item to Shift-click it. If both buttons hold the same modifier, release both to let it go. Other keys tap once per press. Off, other windows and invalid profile data leave the buttons unchanged.

For RuneLite under XWayland, install `luajit`, `libx11` and `libxtst`. The binding starts a small helper for the duration of a hold so that mouse clicks carry the modifier. Switching profiles keeps the original key held until release. Leaving the game window releases the modifier immediately.

The service saves the selection and edits for all bars in `$XDG_STATE_HOME/omarchy-runelite-pip/mouse-profiles`. The state directory defaults to `~/.local/state`.

#### Connect Hyprland once

The widget needs a Hyprland Lua binding to send keys. If you already have RuneLite bindings, keep your `is_runelite_main(window)` check and `RUNELITE_MICE` device list. Replace the two fixed side-button bindings in `~/.config/hypr/runelite.lua` with the following code.

```lua
local config = os.getenv("XDG_CONFIG_HOME") or (os.getenv("HOME") .. "/.config")
local profiles = loadfile(config .. "/omarchy/plugins/xavier-castro.runelite-pip/mouse-profiles.lua")
if profiles then
  profiles()(o.bind, is_runelite_main, RUNELITE_MICE)
end
```

Run `hyprctl reload` once. Profile changes take effect on the next press without reloading.

### Optional live companion

[PiP Companion](companion/README.md) adds exact absorption, HP, Prayer, combat detection, confirmed activity, idle after activity, idle time and logout estimates. It detects Power Surge from game messages even when desktop alerts are off. Run `./companion/build.sh dev` from this checkout to start a separate development client. This does not install the companion into Bolt.

The widget reads the selected client's private `$XDG_RUNTIME_DIR/runelite-pip-<pid>.json` file. It ignores malformed updates and falls back to the existing feeds after five seconds without a fresh tick. The companion opens no network port.

### Farming for profit

In **Farming**, choose **Route** for a 15-stop run ending at the Farming Guild bank. **Inventory** lists equipment, teleports, seeds, and ultracompost for that route. Bring 18 charges on the first run and 13 on later runs once the cacti and bushes are established. **Copy for Notes** copies the entire selected guide for pasting into RuneLite.

Both guides use a fixed ranarr and jute route. They work offline and stay the same when prices change. Check **Crops** for the highest estimated gp per growing hour in each patch type. **Plant × qty** gives the seeds per patch. **Net gp** is the estimated return on one patch per cycle. **gp/h** assumes you harvest as soon as the crop is ready. Use net gp to decide whether a detour is worth it. Travel and harvest time reduce the hourly rate.

- Allotments, hops (including fibre crops), herbs, limpwurt and giant seaweed need replanting. The estimate subtracts the full seed count, one ultracompost and [GE tax](https://oldschool.runescape.wiki/w/Grand_Exchange#Convenience_fee). It values herbs as grimy. To allow for missed harvests, it discounts proceeds by 10%, or 20% for seaweed. These are planning assumptions.
- An asterisk marks plants you can leave in place. The widget checks white berries, jangerberries, poison ivy berries, cactus spines, papayas and coconuts. Cycle and income refer to full regrowth. Scroll for the one-time planting cost and first harvest time. Subtract that cost once when starting a new patch.
- Character Snapshot's base Farming level filters unlocks. Without it the list includes all levels. Estimates use [level 99 yields](https://oldschool.runescape.wiki/w/Farming#Variable_crop_yield), [hops yields](https://oldschool.runescape.wiki/w/Hops_patch), magic secateurs and the Farming cape. Actual yields vary. Lower levels can earn less.

**Vol/day** counts produce traded on both sides of the GE during the last complete UTC day. The widget uses the highest buy and lowest sell across the latest trades, last complete hour and that day. It drops quotes older than an hour and skips losses. The daily [Wiki prices](https://prices.runescape.wiki/) request runs on the Farming tab and caches the day separately, with five minutes for publication. Failed requests retry at most once a minute.

Produce needs at least 5,000 units traded on **each** side yesterday. Seeds, saplings and compost need 1,000 per side. The last full hour must also show 25 units per side, except that a one-time planting input needs only one recent purchase. Those checks screen out thin markets. They cannot guarantee a buyer at the quoted price.

### Daily profit forecast

**Farming → Profit** estimates gp per day from the fixed route, tracked daily rewards and sapling trades. The forecast starts at 3 runs and 3 sapling batches per day. Choose 0 to 6 runs and 0 to 3 batches. Both choices reset when the shell restarts.

- Each run sells 9 ranarr and 4 jute harvests with the 10% replant loss from **Crops**, less their seeds, 6.5 ultracompost for 13 bottomless bucket charges and one set of teleports. The teleports are stony and icy basalt, Catherby and Civitas illa Fortis tablets, a teleport card for the Chronicle, two house tablets for Hosidius and Yanille, and an eighth of a ring of dueling(8). The 3 whiteberry bushes and 2 cacti count as established, with no seed, compost or planting cost.
- Herb boxes and battlestaves count once a day when tracked and unlocked, whether or not you claimed them today. Each of 15 herb boxes rolls the herb table 7 times, valued as grimy herbs after tax. Battlestaves sell after tax, less Zaff's 7,000 gp each. Your highest Varrock diary tier in the export sets 15, 30, 60 or 120 a day.
- Saplings add the first ranked trades from **Saplings**, 200 per batch after pots and tax.
- Prices use the same highest buy and lowest sell as **Crops**. Teleports, boxed herbs and battlestaves can fall back to yesterday's average when the last hour has no fresh trade. A part without a price shows **No price**, and the header marks the total as a partial estimate.
- First plantings, bossing and other income are not included.

### Seed to sapling estimates

The popup lists up to three seed and sapling trades with each one's buy and sell price and net profit per sapling and per batch of 200. Mainstream training trees (maple, yew, magic, papaya, palm, dragonfruit, calquat and mahogany) rank ahead of the other varieties, then by batch profit. Prices come from the [OSRS Wiki real-time prices API](https://prices.runescape.wiki/) through `curl` on open, right-click, and every minute while the popup stays open. The list stays up during a refresh. It requests the last complete hour by timestamp, allowing five minutes for publication. It sends no character data.

- For the seed and filled pot, budget the higher of the latest instant-buy price and the hourly average. For the sapling, use the lower of the latest instant-sell price and the hourly average. Subtract the 2% Grand Exchange tax, rounded down and capped at 5 million gp per item.
- If a newer trade on the other side of the exchange suggests a higher cost or a lower sale price, use that more conservative price.
- Require at least 25 units of each seed and sapling on each side of the market last hour to filter out thinly traded pairs.
- Assume you buy 200 seeds and filled pots and sell 200 saplings, and rank by the profit on that batch.
- Skip missing prices, trades more than 30 minutes old and hourly buckets that started more than 135 minutes ago. Show only a positive margin.

This assumes free watering and one sapling per seed. A batch of 200 can take longer than an hour to fill, and longer still for a thinly traded pair.

**Copy for Notes** beside each trade replaces the clipboard with that trade's two lines, prices per item:

```text
Buy 200 Yew seed @ 10,315 gp
Sell 200 Yew sapling @ 11,285 gp
```

With two or more trades listed, **Copy all** beside the heading copies every trade in the listed order, a blank line apart, for a single paste.

The widget can't write to RuneLite's **Notes** panel, so paste it yourself. Click at the end of your notes, press Enter for a fresh line, then press Ctrl+V. Each button shows **Copied** once `wl-copy` accepts the text, and **Copy failed** if it exits with an error or isn't installed. Notes keeps every paste, so pasting a trade twice adds it twice.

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

- The plugin recognizes the RuneLite window classes used by Bolt, the official launcher, the AUR package and the companion development client. The game title must be `RuneLite` or `RuneLite - <character>`. RuneLite's other windows (splash screen, dialogs, popped-out panels) share the class but not that title, so they are ignored. If you run several clients, the most recently focused one is shown.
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
