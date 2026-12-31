# 2026-12-31T15:56+08:00 — ask-uat review: preserve per-item sending state and correct direct-fix completion instructions

Third-party review corrections for the per-item UAT send-back round.

Confirmed and fixed:
- `src/features/uat/feedback.ts`: the no-`subagent` fallback no longer says to wait for a nonexistent subagent completion; it now tells the main agent to record and link the change after implementing the fix directly. `prompt.ts` also names the actual `UAT send-back` heading rather than a different literal marker.
- `ui/uat/App.tsx`: replaced the single in-flight item id with a per-item set, so starting item B no longer re-enables item A and permits duplicate dispatch. A pending draft save is awaited before `/api/send`, and the current item's checkbox/exit controls cannot race its in-flight send.
- Added browser coverage for two concurrent sends and for failure preserving the editor/note and allowing retry; added unit assertions for the direct-fix completion instruction. Stabilized the new SSE watcher test by waiting for the actual connection and allowing a bounded watcher interval under the compatibility matrix load.
- Updated the approved spec status and AGENTS.md verification notes.

Evidence:
- `pnpm typecheck` green; `pnpm test`: 71 files / 1261 tests green.
- `pnpm ui:typecheck` green; `pnpm ui:build` updated UAT assets; full Playwright suite: 35/35 green on the final run.
- Real pi 1.12.0 + pi-subagents 0.91.0: two send-backs launched two distinct background `worker` runs; the second was delivered by steering while the first main turn was still active. A separate completion run produced `result.txt`, then main-session tool calls `subagent, record_change, uat_item` and a ledger `link` event attaching the new record to `U-COMPLETE`.
- Non-interactive host smoke returned `OK`.
- Compatibility: the UAT SSE test initially flaked on 1.5.0 under four-sandbox load; after the test-timing fix, 1.5.0 passed all 1225 tests. A later full matrix run hit unrelated pre-existing `init` timeouts on 1.9.1/1.10.0; both hosts then passed all 1225 tests when rerun together. The original implementation round's full 1.3.0–1.12.0 matrix was green, and no host API usage changed in these review corrections.
- `pnpm ui:check`'s build succeeds; its git-clean assertion remains meaningful only after these uncommitted review corrections are committed.
