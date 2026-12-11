# 2026-12-11T15:32+08:00 — Migrate pi compatibility window to 1.6.0–1.9.1 (floor 1.2.0)

Migrated the pi host-compatibility window to include **1.9.1** (published 2026-12-10 21:52 UTC). No plugin code changed for behavior — the only code edits are version declarations inside source comments.

### Measurement

- devDependencies: `@earendil-works/pi-ai` / `pi-coding-agent` / `pi-tui` → `^1.9.1` (installed 1.9.1; pnpm auto-extended `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, which is pnpm-owned).
- `pnpm check:compat` — **window 1.6.0, 1.6.1, 1.7.0, 1.8.0, 1.9.0, 1.9.1 all green**; probe lines 1.5 (1.5.0/1.5.1/1.5.2), 1.4, 1.3, 1.2 all green. Each version: install → `tsc --noEmit` → 1176 tests → keybinding audit → dist hash. **public floor stays 1.2.0**, peer `>=1.2.0` unchanged (the script confirms declared == measured).
- Local gates: `pnpm typecheck`, `pnpm test` (70 files / 1212 tests), `pnpm ui:typecheck`, `pnpm ui:check` (build produced no asset changes).
- Real-host smoke: `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` → `OK`, exit 0, no extension warnings (global pi is 1.9.1).
- `pnpm check:keybindings ctrl+a ctrl+j ctrl+alt+y ctrl+r` → unchanged verdict (ctrl+alt+y free at both layers; ctrl+a/ctrl+j still 🟡 selector-scope suppression; ctrl+r still 🔵 `app.session.rename`).

### dist drift 1.9.0 → 1.9.1 (tarballs unpacked, per-function hashes)

Only 2 of the 7 tracked host files changed:

- `core/agent-session.js` — one region (3 hunks): the system prompt now carries the current model. `systemPrompt` getter and `_preparePromptAndToolLoadout` set `model: this._promptModel()` (new private helper returning `{ id, name, provider }`), and `buildSystemPromptSections` renders it as a `model` section (upstream comment: Qwen4-class models reason less when the prompt does not name them). `_preparePromptAndToolLoadout` is the only function whose hash changed; `cycleModel`, `sendUserMessage`, `_preparePrompt`, `_tryExecuteExtensionCommand`, `_prepareRun`, `_reload`, `_applyToolLoadout`, `getLastAssistantText`, `setActiveToolsByName`, `_restoreToolsFromTranscript`, `reload` are byte-identical to 1.9.0 → favorites' two patches, autostart dispatch and the bare `/ask-spec` arming path (which opens inside the `input` hook before `_prepareRun`) are unaffected. Our banners append to `event.systemPrompt`, so they still land after the rebuilt text.
- `core/extensions/types.d.ts` — additive: re-exports the new `SystemPromptModel` type (`core/extensions/index.d.ts` follows).

Unchanged: `model-selector.js`, `compaction.js`, `compaction/utils.js`, `usage-totals.js`, `core/keybindings.js`, `resource-loader.js`, `main.js`, `extensions/runner.js`, `agent-session-runtime.js`; pi-tui `select-list.js` / `settings-list.js` / `tui-alt-screen.js` / `keybindings.js`.

Everything else in 1.9.1 is Radius: `model-resolver.js` default model for the `radius` provider (`balanced` → `deepseek-v4.1-flash`), `settings-schema/settings-manager` `radiusIntroShown`, `interactive-mode.js` `/radius` builtin + `playRadius()` morph on startup, `export-html/template.js` usage accounting, `package-manager-cli.js` launcher path. `/radius` is a host builtin, so autostart's pre-validation (extension commands only) cannot dispatch it; the interactive-mode shutdown chain is untouched.

### Docs synced

- `AGENTS.md`: 「当前」line (1.9 line now has .0 + .1; matrix 1176 per version; measured 1.2.0 → 1.9.1), the internal-sync section (window → 1.9.1, `cycleModel` range → 1.9.1), a new **1.9.1 per-file conclusion** section, and every feature's 已验证 block re-stamped for this round.
- `README.md` / `README.zh-CN.md`: Requirements / 版本要求 → verified `1.2.0 – 1.9.1` (badge and floor unchanged at 1.2.0, no upper bound).
- `CHANGELOG.md`: one Unreleased bullet.
- Source comments carrying support declarations (`autostart`, `compact`, `favorites`) moved to the 1.9.1 window; per-version facts kept as facts and extended only where actually diffed.

## Evidence

- `pnpm check:compat` output: window all pass, probe all pass, `public floor: 1.2.0 ← peer: declared >=1.2.0, expected >=1.2.0`.
- `/tmp/pi-diff-191` holds both tarballs for the drift comparison (transient).
