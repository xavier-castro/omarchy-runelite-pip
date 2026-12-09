# Repository Guidelines

## Project Structure

RuneLite PiP is an Omarchy shell service that shows the RuneLite client in a picture-in-picture window. The core files live at the repository root.

- `manifest.json` declares the plugin metadata and service entry point.
- `Service.qml` reads Hyprland client and monitor state, controls visibility and focus, and saves placement.
- `PipWindow.qml` renders the Quickshell overlay and handles capture, clicks, dragging, and resizing.
- `Model.js` contains pure functions for client detection, workspace visibility, panel selection, geometry, and saved placement.
- `i18n/en.json` holds English strings. `test/model.test.js` contains the model tests.

## Development Commands

Run these from the repository root.

- `node --test test/` runs the unit suite without a compositor.
- `omarchy plugin validate .` validates the plugin and its manifest.

For a live check, use an enabled development copy in Omarchy. Run `omarchy restart shell` to reload the service, then open RuneLite and switch workspaces. Live testing requires Hyprland configured in Lua.

## Coding Style

Use two spaces for indentation and lower camel case for functions and QML properties. QML component filenames use UpperCamelCase. Follow the surrounding file's JavaScript style. Keep `Model.js` compatible with QML's `.pragma library` and pass in plain data so its rules can run under Node. Use dotted translation keys such as `pip.untitled` for user-facing strings.

## Testing Guidelines

Use Node's built-in `node:test` and `node:assert/strict` with descriptive test names that state the expected behavior. Add regression cases to `test/model.test.js` for changed model rules. For QML or compositor changes, verify the affected behavior in a live session, such as visibility across workspaces, built-in panel selection, click-to-focus, or placement after a shell restart.

## Commits and Pull Requests

Use the prefixes seen in history, such as `feat:`, `feat(plugin):`, and `docs:`, followed by a short description. In pull requests, summarize what changed and how you verified it. Link a relevant issue when available and include a screenshot or short recording for visible changes.
