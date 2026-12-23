# 2026-12-23T20:44+08:00 — ask-uat short-headline review corrections and compatibility regressions

Third-party review corrections for the short-module-headline round.

- Renamed the remaining empty-headline error from `empty sentence` to `empty headline`.
- Updated the ledger payload comment, round-view comment, constants comment, UI expansion comment and README/AGENTS wording so first-level `text` is consistently described as a headline rather than a sentence.
- Changed representative English test fixtures from full outcome sentences to short module headlines.
- Extended the Han-cap test to prove an overlong replacement does not overwrite the previously recorded list.
- Extended the ledger parser test to prove a legacy Chinese headline over 12 Han characters remains readable, while the pre-existing 200-character payload cap is still enforced.

Validation: targeted UAT tests (69), full `pnpm test` (70 files / 1230 tests), `pnpm typecheck`, `pnpm ui:typecheck`, `pnpm ui:build`, LSP diagnostics on all changed TypeScript files, and real pi 1.11.0 smoke all pass. UI assets remain unchanged.
