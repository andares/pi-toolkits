# 2026-12-12T13:56+08:00 — Migrate pi compatibility window to 1.7.0–1.10.0 (floor 1.3.0)

Migrated the pi compatibility window to 1.7 / 1.8 / 1.9 / 1.10 after 1.10.0 shipped (`npm view` latest = 1.10.0). No plugin code changed; the host bumped its own system prompt's model section.

**Window (mandatory, 4 lines)** — 1.7.0, 1.8.0, 1.9.0, 1.9.1, 1.10.0: every version green (install → `tsc --noEmit` → 1176 tests → keybinding audit → tracked-dist hash compare). Local gate before the matrix: `pnpm typecheck` clean, `pnpm vitest run` 70 files / 1212 tests passed.

**Probe (detection, 4 lines)** — 1.6.x / 1.5.x / 1.4.x / 1.3.x: all green, so the budget was spent in full and the walk stopped at the budget edge, not at a failure. 1.2.x was measured green last round but sits outside this round's probe budget (window slides one line, probe follows), so it left the declaration.

**Public floor = 1.3.0**; peer `>=1.3.0` (no upper bound), matching what `pnpm check:compat` measured. README badge + Requirements (en/zh) now say `pi >= 1.3.0`, verified `1.3.0 – 1.10.0`.

**Dist drift 1.9.1 → 1.10.0** (tarballs unpacked, `diff -rq` + per-function hashes):
- Byte-identical: `model-selector.js`, `compaction.js`, `compaction/utils.js`, `usage-totals.js`, `core/keybindings.js`, `extensions/runner.js`, `agent-session-runtime.js`, `main.js`; pi-tui `select-list.js`, `settings-list.js`, `tui-alt-screen.js`, `keybindings.js`.
- `agent-session.js`: 36 diff lines, 3 hunks. New `_currentBaseSystemPromptOptions()` re-stamps `_baseSystemPromptOptions.model` from `_promptModel()` before `emitBeforeAgentStart()` and `getSystemPromptOptions()` (fixes extensions seeing the previous model after a switch). `_prepareRun` is the only function whose hash moved, and only its emit argument; `cycleModel` / `sendUserMessage` / `_preparePrompt` / `_tryExecuteExtensionCommand` / `_preparePromptAndToolLoadout` / `reload` / `_applyToolLoadout` / `getLastAssistantText` / `setActiveToolsByName` / `_restoreToolsFromTranscript` are hash-identical.
- `types.d.ts`: additions only — `PendingNamespace`, `pi.registerPendingNamespace()`, `pi.getPendingNamespaces()`, runtime `pendingNamespaces` map, `reachesTools` doc clarification. The single behaviour break (codemode `reachesTools` returns `[]`) does not touch this package.
- `resource-loader.js`: context-file dedup by realpath + platform casing; `HOST_PROVIDED_EXTENSION_PACKAGES` (contains `typebox` / `@sinclair/typebox`) unchanged → peer rule unchanged. `extensions/loader.js`: same path key plus the pending-namespace registry.
- `interactive-mode.js`: only `RADIUS_INTRO_ENABLED = false` (startup morph and `/radius` disabled); shutdown chain untouched. `cache-stats.js` keys cache entries by `responseModel`; `tools/file-mutation-queue.js` normalizes case for not-yet-existing files.
- pi-tui: `tui.js` exports `SEGMENT_RESET` and splits `applyLineResets` / `resolveFakeCursors` into per-line helpers (`prepareTextLine` / `resolveFakeCursor`, signatures stay); `tui-main-screen.js` rewrites regular-mode frame reuse; `utils.js` adds a Greek/Cyrillic single-codepoint fast path.

**Keybindings** — `pnpm check:keybindings ctrl+a ctrl+j ctrl+alt+y ctrl+r`: same verdict as 1.9.1, no 🔴. `ctrl+alt+y` free on both layers; `ctrl+a` / `ctrl+j` only 🟡 selector-scope shadowing; `ctrl+r` still the 🔵 `app.session.rename` hint. `core/keybindings.js` is byte-identical to 1.9.1.

**Smoke** — real pi 1.10.0: `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` → `OK`, exit 0, no Extension warning.

**Docs touched**: `AGENTS.md` (current-line, history, resource-loader note, mirror-obligation window statement, new 1.10.0 per-file section, seven feature `已验证` blocks), `README.md` / `README.zh-CN.md` (badge + Requirements), `CHANGELOG.md` (`## Unreleased` host-compatibility bullet), `package.json` (peer floor), `pnpm-workspace.yaml` + `pnpm-lock.yaml` (pnpm's own `minimumReleaseAgeExclude` pins and the dependency bump).

Commit `0dee0d7`, not pushed, not released (per Release policy).
