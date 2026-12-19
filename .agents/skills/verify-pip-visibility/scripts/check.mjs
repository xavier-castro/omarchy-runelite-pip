#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const path = process.argv[2] ?? new URL('../../../../Model.js', import.meta.url);
const source = readFileSync(path, 'utf8').replace(/^\.pragma library\s*$/m, '');
const model = vm.createContext({});
vm.runInContext(source, model, { filename: String(path) });

const panels = ['eDP-1', 'LVDS-1', 'DSI-1'];
const outputs = [...panels, 'DP-1', 'HDMI-A-1'];
const games = [null, {}, ...[1, 2, -2, -3].map(id => ({ workspace: { id } }))];

function* layouts(remaining, names = []) {
  if (!remaining) {
    yield [];
    return;
  }
  for (const name of outputs) {
    if (names.includes(name)) continue;
    const variants = [{ name, disabled: true }];
    for (const active of [1, 2]) {
      for (const special of [0, -2, -3]) {
        variants.push({ name, activeWorkspace: { id: active }, specialWorkspace: { id: special } });
      }
    }
    for (const rest of layouts(remaining - 1, [...names, name])) {
      for (const first of variants) yield [first, ...rest];
    }
  }
}

let cases = 0;
for (let count = 0; count <= 3; count++) {
  for (const layout of layouts(count)) {
    const enabled = layout.filter(m => !m.disabled);
    const panel = enabled.find(m => panels.includes(m.name))?.name ?? '';
    const visible = new Set(enabled.flatMap(m => [m.activeWorkspace.id, m.specialWorkspace.id]));
    for (const focus of enabled.length ? enabled : [null]) {
      const monitors = layout.map(m => ({ ...m, focused: m === focus }));
      const target = model.pipMonitorName(monitors);
      for (const game of games) {
        const id = game?.workspace?.id;
        const wanted = id !== undefined && !visible.has(id);
        const show = model.shouldShow(game, monitors);
        if (show !== wanted || target !== panel) {
          console.error(JSON.stringify({ game, monitors, expected: { show: wanted, target: panel },
            actual: { show, target } }, null, 2));
          process.exit(1);
        }
        cases++;
      }
    }
  }
}
console.log('PASS:', cases, 'workspace and panel cases');
