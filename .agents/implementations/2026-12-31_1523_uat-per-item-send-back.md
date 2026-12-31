# 2026-12-31T15:23+08:00 — ask-uat: per-item send back delivers to the live session and delegates to background subagents

Implemented per-item send-back for `/ask-uat` per the approved spec and `design/ask-uat.ptr` (`dec-page` updated + new `sendback-page` board).

What changed:
- **Server/API (`src/features/uat/server.ts`)**: added `POST /api/send` (validates note non-empty / length / item / closing; appends `reject`, calls `onSend(item)`, appends `send` for `[item]`; synchronous dispatch errors return 500 and leave the draft). Removed `/api/continue` and `onContinue`; `/api/reject` is now draft-save only; `/api/exit` keeps busy/closing guards. Added `agentBusy` to payload and the ledger watcher signature so busy transitions broadcast SSE `state`.
- **Message & prompt (`src/features/uat/feedback.ts`, `prompt.ts`)**: replaced batch `buildUatFeedback` with single-item `buildUatSendBack`, including item id, capped records, optional spec, verbatim note, explicit background-`subagent` delegation (no `async:false`, no `subagent_wait`, end turn), post-completion `record_change` + `uat_item op="link"` instructions, and direct-fix fallback when `subagent` is absent. Extended `UAT_MODE_BANNER` with the same rules.
- **Wiring & guard (`src/features/uat/index.ts`, `src/index.ts`)**: `registerUat(pi, gates, options)`; `onSend` builds the message and calls `pi.sendUserMessage(message, { deliverAs: "steer" })`. Registered UAT gate (`order: 30`) blocking `subagent_wait` and `subagent`/`subagent_workflow` with `async:false` while the phase is active.
- **UI (`ui/uat/*`)**: editor primary `Send back` (`.send-now`) reads the live editor value; `Hide note` is a secondary ghost; rejected rows distinguish draft (amber, inline `Send back`) vs delivered (green `Delivered` badge, delivered-to-agent status); footer drops Continue and shows an Agent working/idle status card with sent-back/delivered counts; EN/CN copy updated; `Finished` no longer has `continue`; assets rebuilt.
- **Docs/tests**: updated README.md / README.zh-CN.md / AGENTS.md / CHANGELOG.md / init `uat-readme` template / `.agents/uat/README.md`; rewrote unit and Playwright tests and mock server (`/api/send`, `/__uat_busy`).

Evidence:
- `pnpm typecheck` green; `pnpm test` 71 files / 1261 tests green.
- `pnpm ui:typecheck` green; `pnpm ui:build` updated `src/features/uat/assets/`; `pnpm ui:test:browser` 33/33 passed (including per-item send-back, draft/send flow, editor send, Agent idle/working, no Continue).
- `pnpm check:compat`: window 1.9.0–1.12.0 and probes 1.8/1.7/1.6/1.5/1.4/1.3 all green (1225 tests per version), public floor stays 1.3.0.
- Real pi 1.12.0 smoke: `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` returned `OK`; tmux session `/ask-uat` → `POST /api/send` returned 200, `deliveredAt` written, page stayed reachable, main session received the single send-back message and began handling it (with `--no-extensions`, pi-subagents was not loaded, so the direct-fix fallback branch ran; live background-subagent launch still needs a manual check in a session with pi-subagents installed).
