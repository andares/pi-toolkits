# 2026-12-03T14:46+08:00 — ask-uat exits and send-back notes: Close &amp; exit, per-item reject notes, unified Continue

Implements `specs/按方案开干吧.md` (approved 2026-12-03) on top of `specs/ask-uat.md` / `specs/uat-redesign-and-queue.md`.

## What changed

**Ledger** (`src/features/uat/ledger.ts`): new page-only events `reject {item, note}` / `unreject {item}` / `send {items}` (v stays 1; old readers skip unknown types). Items are now three-state — open / rejected (`sentBack`, with `rejectNote` and `deliveredAt`) / checked — with latest-decision-wins: reject clears a tick, check clears a rejection, a newer reject clears delivery. `review` = open + sentBack in evidence order (page list and the clustering work order's "already open items" both use it, so a sent-back item is never re-created as new). merge transfers the newer rejection into an unaccepted target instead of silently dropping a rework request. `counts.sentBack` added.

**Feedback message** (`src/features/uat/feedback.ts`, new): `buildUatFeedback` — one block per rejected item (title, max 3 record ids + `+N more`, optional spec line, the note verbatim, multi-line notes indented into the list item), accepted/undecided as one counts line, a closing instruction to rework + `record_change` + ask for `/ask-uat` again. English scaffolding, notes preserved verbatim (bound is 2000 chars at input time, never truncated here).

**Server** (`src/features/uat/server.ts`): routes `POST /api/reject` (empty note allowed while typing; >2000 → 400; unknown item → 404), `/api/unreject`, `/api/continue` (closing lock → 409; busy → 409; any empty note → 400 `{error:"note required", items}`; then `onContinue`, then reply, then close on next tick), `/api/exit` (same guards, sends nothing). A `closing` flag also 409s late reject/unreject/toggle so an in-flight autosave cannot rewrite what was just delivered. `close(reason)` broadcasts `closed {reason}` before shutting down (off / idle / session / shutdown / continue / exit reasons), so the page never mistakes a CLI-side close for a lost connection.

**Wiring** (`src/features/uat/index.ts`, `prompt.ts`): `onContinue` sends the message via `sendUserMessage` and only then appends the `send` event (a write failure warns but does not fail delivery); `onClose` goes through `leave()` so the phase tool and idle timer are cleaned up; clustering's "already open items" now uses `review`; the phase banner tells the agent not to recreate sent-back items; `describeCounts` reports rejected.

**Page** (`ui/uat/App.tsx`, `api.ts`, `styles.css`): Close &amp; exit in the header (native confirm naming the undelivered count, flushes open notes first, terminal state, `window.close()` best-effort); per-item Send back opens a red editor panel with a textarea that grows 72→180px then scrolls, maxlength 2000 + counter, 500ms-debounced autosave serialized per item (blur / Hide note / Close / Continue all flush first); rejected cards show the note (3-line clamp), `rejected <time> · delivered|not delivered`, Edit note / Reopen / Undo rejection / Hide note; a fixed footer bar (3 pills + Send feedback &amp; continue, disabled with "N notes required" while a rejected note is empty); rejected segment added to the progress track, legend and header meta; terminal overlay with distinct copy for continue / exit / closed(reason) / unreachable; `ApiError` carries the server's error message so 409s show as "agent is running".

**Docs**: init template `uat-readme.md` + project contract now describe the three new events and the new rule 2 ("Decisions are immediate; Continue only delivers"); README/README.zh-CN rewrite the page section and the ledger rule (no more "no submit"); AGENTS.md uat feature gains the 2026-12-03 decision block, new file rows, updated verified/known-boundary sections; CHANGELOG `## Unreleased` carries four operator-visible bullets.

## Evidence

- `pnpm typecheck`, `pnpm test` — 63 files / 1101 tests green (UAT now 7 files / 128 cases; new: ledger rejections 11, feedback 6, server routes 7, index exit/feedback 3).
- `pnpm ui:typecheck`, `pnpm ui:build` green; `pnpm ui:check` red only on the uncommitted-assets assertion (repo convention: passes after this commit).
- Playwright against the real build with a mock state server: Close &amp; exit confirm shows the undelivered count and lands on "Acceptance closed"; Send back opens the focused editor; textarea height 72px → 82px (3 lines) → 180px cap with internal scroll; emptying a note disables Continue and shows "1 rejected note still need text"; typing again shows "saved" and re-enables; Continue lands on "Feedback sent"; Hide note collapses back to the rejected card; SSE-offline reload still renders from cache.
- Real pi 1.7.0 smoke: `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` → `OK`, no extension warnings.
- Refresh probe (temporary vitest run of `refreshFramework` dry-run against this repo): `/ask-init refresh` will update `.agents/uat/README.md` from the new template (project contract reverted to its anchor state so refresh, not a hand edit, owns the rewrite). Operator action still owed: run `/ask-init refresh` once.

## Known edges (deliberate)

- Two pi sessions each holding a page can both Continue (per-process closing lock only) — duplicate feedback, never data loss; no cross-process lock by design.
- A `send`-event write failure warns but the message is already out; delivered marking follows the ledger.
- Old toolkit versions reading a new ledger skip the new event types as malformed lines (counted in `skipped`) — rejections simply stay invisible there; nothing crashes.
