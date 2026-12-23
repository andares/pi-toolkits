# 2026-12-23T19:59+08:00 — ask-uat round-summary rows become short module headlines

The `Shipped this round` list's first-level `text` changed from a module-outcome sentence to a short module headline: module + the coarse thing it gained, fixed or changed this round. Details remain in `details` under the row.

- `src/features/uat/prompt.ts` (`buildRoundSummaryStep`): asks for a short headline, about 10 Chinese characters and never more than 12 (English: a few words), with concrete changes in `details`. The old "sum up / pick 1–2 core features / shared direction" full-sentence phrasing is removed.
- `src/features/uat/features-tool.ts`: tool description, parameter description and guidelines updated; execution now counts Han characters in `text` and rejects a row above 12 Han characters (naming the row and pointing specifics to `details`). ASCII labels such as `ask-talk` do not count.
- `src/features/uat/constants.ts`: added `MAX_FEATURE_HEADLINE_HAN_CHARS = 12`; `MAX_FEATURE_CHARS = 200` remains the legacy ledger payload guard.
- `src/features/uat/features-tool.test.ts`: added the 12-Han cap test (ASCII label and exact 12 Han accepted; 14 Han rejected).
- `src/features/uat/prompt.test.ts`: updated the summary-step expectations (short headline, 10/12 Chinese characters, no old sentence phrasings).
- `README.md` / `README.zh-CN.md`: `Shipped this round` description updated to module headlines.
- `AGENTS.md`: added 崔总 2026-12-23 short-headline decision, marked the earlier decision's headline form superseded, updated feature layout rows and verified block.
- `CHANGELOG.md`: Unreleased ask-uat bullet.
- `ui/uat/App.tsx`: header comment wording only.

Historical `features` events are untouched; Regenerate or `/ask-uat summary` writes rows in the new shape.

## Evidence

- `pnpm typecheck` clean; `pnpm ui:typecheck` clean.
- `pnpm test`: 70 files / 1230 tests green.
- `pnpm ui:build`: assets unchanged (`src/features/uat/assets/` / `src/features/review-page/assets/` no diff).
