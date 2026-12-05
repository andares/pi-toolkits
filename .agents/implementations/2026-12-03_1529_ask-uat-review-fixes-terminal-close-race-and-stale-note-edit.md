# 2026-12-03T15:29+08:00 — ask-uat review fixes: terminal close race and stale note editors

Third-party review follow-up for `specs/按方案开干吧.md`, limited to two reproduced races in this round's new page code.

## Findings and fixes

1. **Terminal SSE/HTTP race.** The server emits `closed {reason:"continue"|"exit"}` immediately before shutting down. If that event reached the browser before the terminal HTTP response, `finish("closed", reason)` won the race and the operator saw the generic “The page server was closed” instead of “Feedback sent” (or the explicit silent-exit copy). `ui/uat/lifecycle.ts` now maps those two reasons to the same terminal states as the HTTP path; `ui/uat/App.tsx` uses the mapping in the SSE subscriber.
2. **Stale hidden editor blocked both exits.** While a note was being edited, another session could drop/merge/accept/reopen the item. The item disappeared from `review`, but its id remained in `editing`; `flushAll()` then kept posting the invisible draft, received 404, and aborted both Continue and Close & exit. Every server snapshot now goes through `applyState`, which retains only editors whose items are still rejected and clears stale timers/drafts before rendering.

Also corrected the singular footer copy (“1 rejected note still needs text”). No backend contract or visual design changed.

## Evidence

- Both issues were reproduced with Playwright against the real built UAT assets and a deterministic mock state server before editing: the first produced “Acceptance closed / The page server was closed”; the second produced `Note not saved: unknown item` and no terminal state.
- After the fix, the same external-drop scenario reaches “Acceptance closed”; forcing `closed: continue` before the response produces “Feedback sent / The agent is continuing. Acceptance mode has ended.”
- Added `ui/uat/lifecycle.test.ts` (5 cases) for terminal reason mapping and stale-editor pruning.
- Full gates: `pnpm typecheck`; `pnpm test` 64 files / 1106 tests green; `pnpm ui:typecheck`; `pnpm ui:build`; real pi 1.7.0 print-mode smoke returns `OK`. `pnpm ui:check` builds successfully and fails only its expected git-clean assertion while the newly built assets remain uncommitted.
- `git diff --check` clean. Temporary browser/mock-server artifacts were removed.
