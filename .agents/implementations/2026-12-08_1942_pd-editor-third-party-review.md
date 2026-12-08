# 2026-12-08T19:42+08:00 — Third-party review: PD 输入框 placeholder 与验收矩阵修正

A third-party review found two integration issues and four missing acceptance areas in the original PD-editor round; it did not alter the parallel UAT/talk work.

- **Placeholder parity**: both `ui/src/styles.css` and `ui/uat/styles.css` now set `--pd-placeholder-color: #757575` and `--pd-placeholder-opacity: 1`. A direct Chromium probe had measured the note placeholder as `rgb(43,26,36) / 0.5` rather than the native grey.
- **Verification placement**: the spec verification paragraph was moved out of the `ask` section and into the `spec` section of `AGENTS.md`.
- **CSS cleanup**: removed an accidental literal `\\n` from the new note-editor CSS comment; no runtime styling depended on it.
- **Browser coverage**: `ui/tests/multiline-pd.spec.ts` grew from 7 to 11 cases. New cases exercise Enter list continuation, Tab/Shift+Tab, Escape-then-Tab, IME save with a stale signal, composer 220px cap + internal scrolling + blur collapse at 700px with reduced motion, and UAT 500ms autosave + one Continue delivery. The mock server now resets talk notes/draft/sent between tests as well as spec/UAT state.

The same review also fixed four promptdown library contracts (initial maxLength, pending-history cancellation, synchronous `getContentHeight`, and form-value synchronization). Those changes live in the promptdown working tree and need a separate editor release; this project is still consuming the published 0.5.1 package.

## Evidence

- `pnpm --filter @andares/pi-toolkits-ui test:browser`: 11/11 in Chromium against built assets and the mock API.
- `pnpm typecheck`: green.
- `pnpm test`: 70 files / 1201 tests green.
- `pnpm ui:typecheck` and `pnpm ui:build`: green; assets regenerated.
- Real pi smoke: `pi -p --no-extensions -e ./src/index.ts --tools ''` returned `OK`.
- Promptdown gates: foundation 180 / editor 102 / main 29 unit tests green; Chromium + Firefox browser regression 24/24. WebKit remains pending for the environmental reason already recorded in promptdown FUTURE.md F1.
