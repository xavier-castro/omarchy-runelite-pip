---
name: verify-runelite-pip
description: Drive RuneLite PiP on a live Omarchy and Hyprland desktop. Check workspace changes, panel choice, gestures, idle alerts and OSRS Status after QML or compositor changes.
---

# Verify RuneLite PiP

## Launch

Use a Lua Hyprland development session with Omarchy running. Run commands from the repository root. The display and placement file are shared. Use a dedicated test desktop for client launches. The blank profile can open a large tiled window and take focus. On a shared desktop, use the read-only doctor and avoid launching clients or moving the pointer while someone is working.

For a new development install, use an unused plugin path. Never overwrite a prior install. Skip these steps on an enabled checkout. Restart after service changes.

```sh
id=xavier-castro.runelite-pip
plugins="${XDG_CONFIG_HOME:-$HOME/.config}/omarchy/plugins"
mkdir -p "$plugins"
ln -sT "$PWD" "$plugins/$id" && omarchy plugin enable "$id" && omarchy restart shell
```

## Doctor

Focus a normal workspace on the laptop panel. Run the read-only check before starting the client.

```sh
check=.agents/skills/verify-runelite-pip/scripts/visibility
"$check" doctor
```

The [helper](scripts/visibility) checks the plugin link, manifest, live shell registry, compositor, spare workspace and tools. It uses Bolt's cached RuneLite jars. For another installation, export `RUNELITE_JARS` pointing to a populated `repository2` directory. An empty cache requires one normal launcher install first. If a game is already open, reserve a separate session or use the applicable manual recipe.

## Drive

Read the [feature map](features/README.md). For the automated visibility journey run `"$check" run`. It starts a real Java client with a temporary home and no login. It waits for a mapped RuneLite game frame owned by its PID. The script switches to an unused workspace and returns. RuneLite needs network access. Safe mode changes the title and prevents detection.

## Evidence

Inspect the printed directory under `${XDG_STATE_HOME:-$HOME/.local/state}/runelite-pip-proof/`. Compare `actions.log`, `game.json`, and the monitor and layer JSON at each step. Inspect `away.png` for actual game content. A mapped layer alone cannot prove capture. The screenshot includes the panel and bar. Keep it private unless cleared for sharing.

For manual checks, record each action, the matching screenshot and observable side effects in a new private directory. Save only the relevant region with `grim -g "$(slurp)" "$proof/result.png"`. Keep character data, notification streams and credentials out of reports.

## Cleanup

The run stops its own Java process, deletes its temporary home, and restores the starting workspace and focus on normal completion or failure. Confirm with `hyprctl -j activeworkspace` and repeat the doctor. Keep the proof directory. If this run created the development link, disable the plugin, remove only that link after checking its target, and restart the shell. Preserve pre-existing installs and settings.
