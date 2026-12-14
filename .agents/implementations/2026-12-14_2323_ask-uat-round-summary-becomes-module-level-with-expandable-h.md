# 2026-12-14T23:23+08:00 — Ask-UAT round summary becomes module-level with expandable highlights

Reworked the `Shipped this round` tab from a flat list of one-sentence features into a two-level, module-level report, following 崔总's 2026-12-14 rule: report like an engineering lead upward, not a chore list.

What changed:
- `uat_features` rows now carry an optional `details: string[]` (max 6 lines, 160 chars each). The tool description and prompt ask for one row per module/area the round touched and offer the three phrasings that were asked for: summarize the module, pick its one or two core features, or state the shared direction/effect of the batch. Renames, dependency bumps and internal refactors are explicitly out. The row count follows the change set: the old "6–14 rows, hard cap 16" guidance is gone; 24 rows is a payload guard only.
- Ledger: `FeaturePayload.details` is optional; old `features` events parse unchanged and render flat. `UatFeatureView.details` is always present (empty for legacy rows) and `counts.details` is the sum.
- Page: a row with details is a disclosure button (sentence + meta line + `N details` + chevron), keyboard reachable, `aria-expanded`, one row per toggle. Details render as a muted bullet list under the row. Header and sheet count show `N areas · M details`. Rows without details keep the previous flat layout.
- Design: `design/ask-uat.ptr` round board rebuilt as six module rows with row 01 expanded; validate 0 errors, screenshot reviewed.
- Docs: README/README.zh-CN, AGENTS.md UAT decisions and verified block, the original spec's D5/D6 amended, CHANGELOG Unreleased.

Evidence:
- `pnpm typecheck` green.
- `pnpm test`: 70 files / 1218 tests green.
- `pnpm ui:typecheck` green; `pnpm ui:build` refreshed `src/features/uat/assets/`.
- `pnpm ui:test:browser`: 16 tests green, including the new `ui/tests/uat-round.spec.ts` (click open/close, keyboard Enter, no-disclosure legacy row, header count).
- Real pi smoke: `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` → OK, no warnings.
- Runtime page checked in Chromium against the design (expanded + collapsed screenshots).
