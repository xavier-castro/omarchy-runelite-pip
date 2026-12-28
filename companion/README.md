# PiP Companion (RuneLite plugin)

An optional RuneLite plugin that feeds the RuneLite PiP OSRS status pill. It reads game state through the public RuneLite plugin API and writes it to one private local file. It sends nothing over the network, sends no game input, and never touches RuneLite profiles. The development launcher enables it in its own profile.

## Output

While you are logged in, the plugin replaces this file every game tick:

```
$XDG_RUNTIME_DIR/runelite-pip-<RuneLite Java PID>.json
```

The write happens on a background thread. The plugin writes a `0600` temp file next to the target, then renames it over the target atomically, so a reader never sees a partial file. The file is removed on logout, on world hop, on connection loss, and when the plugin stops. If `XDG_RUNTIME_DIR` is unset, the plugin writes nothing.

```json
{"version":1,"tickTs":1766100000000,"hp":72,"hpMax":99,"prayer":34,"prayerMax":74,"combat":false,"idleMs":2000,"logoutMs":298000,"nmz":true,"absorption":640,"doses":8,"surgeAt":null,"idleSince":null,"active":true}
```

| Field | Meaning | Source |
| --- | --- | --- |
| `tickTs` | Wall clock at the tick, epoch ms | `GameTick` |
| `hp`, `hpMax`, `prayer`, `prayerMax` | Current and base levels | `getBoostedSkillLevel` and `getRealSkillLevel` |
| `combat` | A hitsplat landed on you, or one of yours landed, within the last 8 ticks. Also true while you target an NPC that has an `Attack` option and targets you back | `HitsplatApplied`, `Actor.getInteracting` |
| `idleMs` | Time since the last keyboard or mouse input | `min(getKeyboardIdleTicks, getMouseIdleTicks) * 20` |
| `logoutMs` | Time left before the client's idle logout. `null` in combat | `(getIdleTimeout - idle ticks) * 20` |
| `nmz` | Inside Nightmare Zone: plane above 0 and map regions exactly `[9033]` | same check as the built-in NMZ plugin |
| `absorption` | Absorption points, 0 to 1000. `null` outside NMZ | varbit 3956 |
| `doses` | Absorption doses in the inventory, 0 to 112. `null` outside NMZ or when the inventory is not loaded | items 11734 to 11737, Absorption (4) to (1) |
| `surgeAt` | When the last Power surge spawned, epoch ms. `null` until one spawns, and cleared when you leave NMZ | game or spam message `A power-up has spawned: Power surge` after tag removal |
| `idleSince` | Time in epoch ms when five ticks passed without activity after an action. `null` before the first action, while active or after new input | `Actor.getAnimation`, `Actor.getInteracting`, combat and farming |
| `active` | The last action was within five ticks. Input clears this flag except during a confirmed farming action | same as `idleSince` |
| `activity` | Optional farming action outside combat. One of `plantSeeds`, `potSeeds`, `waterSeedlings`, `plantSaplings`, `rake`, `compost`, `harvest`, `fillPots`, `curePlants` or `waterPlants` | Local player animations, inventory changes and Farming XP |

The companion catches local `AnimationChanged` events between game ticks. It recognizes picking fruit, bushes, herbs and flowers. Digging alone cannot confirm an allotment harvest. It recognizes potting when a filled pot and seed become the matching seedling, and watering when a seedling becomes its watered version. Planting a sapling requires both a consumed sapling and a Farming XP gain on the same tick. Bank updates suppress inventory detection. Inventory contents and XP stay in memory.

Older builds can omit `activity` or `active`. The widget ignores unknown action names and treats missing `active` as unconfirmed.

The file holds no account name, player name, location or chat text.

## Build and test

Tested with JDK 17 and the RuneLite jars that the launcher caches. By default `build.sh` uses the Bolt launcher's cache at `~/.local/share/bolt-launcher/.runelite/repository2` and RuneLite 1.13.10. Override with `RUNELITE_REPO` and `RUNELITE_VERSION`.

```sh
./build.sh
```

This compiles against the cached client and API jars for Java 11 with warnings as errors, runs the tests in a throwaway `XDG_RUNTIME_DIR`, and writes `build/pip-companion.jar`. `PipCompanionPluginTest` drives the real plugin with stub `Client` objects and reads the file it writes.

## Run in development

```sh
./build.sh dev
```

This starts a RuneLite development client with the plugin built in, via [RuneLite’s example plugin entry point](https://github.com/runelite/example-plugin/blob/master/src/test/java/com/example/ExamplePluginTest.java) and `ExternalPluginManager.loadBuiltin`. The client runs with `user.home` set to `$XDG_DATA_HOME/runelite-pip/dev-home` (by default `~/.local/share/runelite-pip/dev-home`), so it gets its own fresh `.runelite` folder and never reads or writes your launcher profile. Log in to start receiving readings. You can disable **PiP Companion** in the plugin list. To inspect the latest status, run

```sh
watch -n 0.6 'cat "$XDG_RUNTIME_DIR"/runelite-pip-*.json'
```

Logging a Jagex account into a development client needs the extra steps in RuneLite's "Using Jagex Accounts" wiki page. This repo does not automate them.

## Limitations

- RuneLite only loads third-party plugins for regular players through the Plugin Hub. Outside the Hub, the supported way to run this plugin is the development client above. It has not been submitted to the Hub.
- `combat` is a heuristic. A fight where nobody hits anyone for 8 ticks reads as out of combat. Poison or other damage on you reads as combat.
- `logoutMs` counts down the client's idle timer only. It does not model other server-side logouts.
- `surgeAt` only knows about spawns the plugin saw while running, logged in and inside NMZ.
- The startup check uses the real RuneLite client without logging in. The event tests use simulated game data.
