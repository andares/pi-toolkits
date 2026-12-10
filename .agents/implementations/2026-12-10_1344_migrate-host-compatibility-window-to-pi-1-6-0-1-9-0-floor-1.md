# 2026-12-10T13:44+08:00 — Migrate host compatibility window to pi 1.6.0–1.9.0 (floor 1.2.0)

- devDependencies: `@earendil-works/pi-{ai,coding-agent,tui}` `^1.8.0` → `^1.9.0`.
- `peerDependencies` floor: `>=1.1.0` → `>=1.2.0` (measured, no upper bound).
- `favorites` selector patch: mirrored pi 1.9.0's `updateList` layout — the model's own
  `label` ("preset", "hf cache") between the disambiguating name and the `[provider]`
  badge (`labelNote`). Hosts before 1.9.0 leave `label` unset, so one layout serves the
  whole window. `filterModels`' new `getPenalty` argument (model `rank`) lives inside the
  stock `filterModels` we delegate to; no change needed.
- `compact` mirror: adopted pi 1.7.0's optional `imageOutput` merge in `combineUsage`
  (drift found by this round's diff; the mirror had stopped at 1.5.0's
  `cost.totalFromProvider`). Optional field, so older hosts are unaffected.
- Version-fact comments updated (window 1.6.0 → 1.9.0, probes 1.2.0 → 1.5.2), README
  badge/Requirements, README compact mirror description, AGENTS.md current line,
  per-file 1.9.0 drift conclusions, and each feature's compat evidence block.

## Compat matrix (pnpm check:compat, 2026-12-10)

- window (mandatory): 1.6.0 / 1.6.1 / 1.7.0 / 1.8.0 / 1.9.0 — all pass
  (install + tsc + full tests 1167 each + keybinding audit + dist hash).
- probe: 1.5.0 / 1.5.1 / 1.5.2 / 1.4.0 / 1.3.0 / 1.2.0 — all pass.
- public floor 1.2.0, peer `>=1.2.0`; 1.1.x was green last round but is outside this
  round's probe budget (declaration follows the measurement).

## dist drift 1.8.0 → 1.9.0 (tarball unpack + per-function hashes)

- SAME: `compaction.js`, `compaction/utils.js`, `usage-totals.js`, `resource-loader.js`,
  `extensions/runner.js`, `agent-session-runtime.js`, `main.js`; pi-tui
  `select-list.js` / `settings-list.js` / `tui-alt-screen.js` / `keybindings.js`.
- `model-selector.js` (9 lines): `updateList` label column + `filterModels`' search text
  built from the whole model object and the new `getModelSearchPenalty` — label mirrored;
  penalty handled by the host path we delegate to.
- `agent-session.js` (3 lines): `getAllTools()` returns `outputSchema`. `cycleModel` /
  `sendUserMessage` / `_preparePrompt` / `_tryExecuteExtensionCommand` / `reload` /
  `_applyToolLoadout` / `getLastAssistantText` / `setActiveToolsByName` byte-identical.
- `core/keybindings.js`: only malformed-file error reporting; binding table unchanged.
- `types.d.ts`: additive (`ToolInfo.outputSchema`; `ProviderModelConfig` moved to
  `provider-composer.ts` and re-exported). pi-ai `Model` gains optional `rank` / `label`.
- `interactive-mode.js`: model autocomplete penalty/label, keybinding load-error warnings,
  provider-specific login labels; shutdown chain unchanged.

## Verification

- `pnpm typecheck` green; `pnpm test` 70 files / 1203 tests green (new: imageOutput merge,
  selector label column).
- `pnpm check:keybindings` and `pnpm check:keybindings ctrl+r`: no 🔴; ctrl+a / ctrl+j /
  ctrl+alt+y unchanged, ctrl+r still only the 🔵 `app.session.rename` screen hint. Real
  key presses on the machine still need the operator's check.
- Real host smoke: `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'`
  on pi 1.9.0 → `OK`, no Extension warning.
