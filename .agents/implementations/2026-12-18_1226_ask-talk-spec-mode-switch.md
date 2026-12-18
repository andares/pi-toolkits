# 2026-12-18T12:26+08:00 — ask-talk: Spec mode switch in the footer composer row

Added an inline Spec mode switch to the `/ask-talk` footer, left of the composer. It matches `design/ask-talk.ptr` (35px pill, whole pill is a role="switch" button, paper/rose palette; off = hairline + neutral track, on = blush gradient + rose track). The switch state lives in `TalkSession.specMode`, is saved via `/api/notes`, returned from `/api/state` (so refresh keeps it), sent explicitly on `/api/continue`, and reset to off for a new reply.

When on, Continue first enters the spec review phase through the new `src/lib/spec-control.ts` registry (`enterFromTalk`): talk builds its normal reply message and asks spec to turn that brief into a kickoff (`buildSpecKickoffFromTalk`, target file `specs/<slug>.md` from the session title or first brief line), then sends the kickoff so the turn already has the spec system prompt and `spec_submit`. When the agent is already in spec mode the plain Continue goes through; when the agent is busy, UAT is open, or the spec control is absent the notes are still sent and a warning explains why spec mode did not start. Talk itself remains a non-phase (no tools, gates, permissions, or prompt banner).

Evidence:
- `pnpm typecheck`, `pnpm ui:typecheck` green.
- `pnpm test`: 70 files / 1228 tests green (new spec control cases, prompt kickoff, talk server specMode persistence/Continue, talk command spec-mode entry/blocked/already/unavailable).
- `pnpm ui:build` updated `src/features/review-page/assets/`.
- `pnpm ui:test:browser`: 22 tests green, including `ui/tests/talk-spec-toggle.spec.ts` (1440/700px single-row geometry, click/keyboard toggle, `/api/notes` persistence, Continue payload specMode true/false).
- Design source: `design/ask-talk.ptr` (paintress validate 0 errors/0 warnings, screenshot reviewed).
- No new host API introduced; `pnpm check:compat` was not rerun.
