# 2026-12-14T23:56+08:00 — Ask-UAT round rows keep independent disclosure state

Third-party review follow-up for the module-level round summary.

Confirmed and fixed two browser-level defects in the original implementation:
- Disclosure state was keyed only by `row.text`, so identical sentences shared state and both rows opened together. The key now includes the global row position plus the sentence, keeping duplicates independent and collapsing moved/rewritten rows after regeneration.
- `.round-toggle` relied on `justify-content: space-between`; without an area/record meta label it was the only flex child and moved to the left. `margin-left: auto` now pins it to the row's right edge in both cases.

Added a duplicate-sentence mock state and two Playwright regressions. Before the fix, Chromium showed the second row changing to `aria-expanded=true` after clicking the first, and measured a 432.1875px right-edge offset for the metadata-free toggle. Both cases pass after the fix.

Also corrected this round's documentation: the browser total is now 18, the disclosure-key description matches the implementation, and the verified entry records the real pi 1.10.0 smoke result instead of saying it was not run.

Evidence:
- `pnpm typecheck` green; `pnpm ui:typecheck` green.
- `pnpm test`: 70 files / 1218 tests green.
- `pnpm ui:test:browser`: 18 tests green (six round-summary cases).
- Focused LSP probe: no errors. Its two warnings are pre-existing and outside this round's changes: `styles.css:716` vendor-prefixed line clamp and `ledger.ts:469` switch-without-default; left untouched per review scope.
