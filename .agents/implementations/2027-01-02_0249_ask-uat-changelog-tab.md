# 2027-01-02T02:49+08:00 — ask-uat Changelog tab: draft bilingual entries and append them to the project changelog

Implemented `specs/关于-ask-uat.md` (approved v1 with annotations: no terminal command, sent-back items excluded from candidates, no confirmation for old-version writes).

What shipped:
- `src/features/uat/changelog.ts`: parse `CHANGELOG.md` (`## Unreleased` + `## <version>` sections) and `CHANGELOG.dev.md` (flat bullet list); render the two-line bilingual entry (`- 中文` + indented `  - English`); append-only writes that re-read the file at write time, touch only those two whitelisted files, keep one blank line before the next heading, create `## Unreleased` before the first `## ` when missing, and never rewrite other bytes.
- `src/features/uat/ledger.ts`: new `changelog` (draft, latest wins, empty list valid) and `changelog-write` (write ledger) events with strict validation; derived `state.changelog` with draft (entries whose reports are all written are hidden), `hasDraft`, `generatedAt`, `written`, and `candidates` (live items, sent-back excluded, minus written, minus missing records). `planClean` / `--clean` now clears the draft while keeping the write ledger.
- `src/features/uat/changelog-tool.ts`: `uat_changelog` tool (whole draft atomically, single-line/length checks, unknown record ids dropped with a mention, payload guard 24 entries / 400 chars per line).
- `src/features/uat/prompt.ts`: `buildChangelogKickoff` (candidates + existing changelog text, fixed bilingual rule — second approved language-naming work order).
- `src/features/uat/server.ts`: `changelog` block on `/api/state`; `POST /api/changelog/generate` (409 busy, 400 no-candidates, 500 could-not-send) and `POST /api/changelog/write` (409 closing/stale-draft/no-changelog/unknown-version, 400 nothing-selected, 500 write-failed; success appends `changelog-write` and broadcasts state).
- `src/features/uat/index.ts`: registers the tool, dispatches the draft with a one-turn grant (rolled back if dispatch fails), adds the tool in the phase loadout, removes it on leave/session switch, clears the draft on `--clean`.
- `ui/uat/*`: third `Changelog` tab right of `Shipped this round`, read-only collapsible existing-file preview, draft rows with an exclude checkbox (struck through and greyed), target select (`Unreleased` + existing versions), `Update changelog` button, auto-draft on first open when no draft event exists and candidates > 0, en+cn copy, CSS.
- `design/ask-uat.ptr`: new board `chg-page` (`Acceptance — changelog`), validate 0 error, screenshot reviewed.
- Docs: AGENTS.md language exception extended to `buildChangelogKickoff`, new 2027-01-01 decision block, file map, verified block; `CHANGELOG.md` `## Unreleased` entry added.

Evidence: `pnpm typecheck` green; `pnpm test` 73 files / 1308 tests green (new changelog.test.ts 23, changelog-tool.test.ts 6, ledger +8, server +6, index +3); `pnpm ui:typecheck` / `pnpm ui:build` green; `pnpm ui:test:browser` 41 tests green (new ui/tests/uat-changelog.spec.ts 6 cases); real pi smoke `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` returned OK. `pnpm check:compat` not rerun (no new host API).
