# 2026-11-30T11:28+08:00 — Review and harden the armed ask-spec state machine

Third-party review of the pi 1.7.0 / armed `/ask-spec` round found and fixed four issues in the new entry path:

1. Arming with bare `/ask-spec`, then entering with `/ask-spec <topic>`, left `armedForBrief` set. A later `off` cancelled only the wait and left the phase active; after leaving, an unrelated message could be consumed as another brief. `enterPhase()` now always clears the flag, and a regression test covers arm → topic → off → ordinary message.
2. The input path did not re-check streaming state. If the agent started while the brief was pending, a followUp/steer message could activate spec tools and permission in the middle of the current run. The handler now cancels the pending brief with a warning and leaves the message untouched when `streamingBehavior` is set or the context is not idle.
3. The input path did not re-check the UAT marker, so UAT opened after arming could overlap spec mode. It now applies the same mutual exclusion as the command, cancels the wait, and warns.
4. Every `/`-prefixed message was ignored as a possible command. That incorrectly rejected valid briefs beginning with a path such as `/tmp/...`. The handler now asks `pi.getCommands()` and skips only a real registered command; path-leading briefs transform normally.

The compatibility-document sweep also updated stale supported-window declarations in autostart, compact, favorites, stash and the gate bus to the measured 1.4.0–1.7.0 window / 1.0.0 floor. These are comments only; no runtime code outside the spec entry path changed.

Verification after fixes: `pnpm typecheck` green; `pnpm test` 61 files / 1049 tests green (41 armed/command integration cases in `spec/index.test.ts`, 109 spec tests overall); `pnpm ui:typecheck` and `pnpm ui:check` green; `pnpm check:keybindings` has no upstream conflict; real pi 1.7.0 print smoke returns `OK`. The full `pnpm check:compat` matrix was rerun: 1.4.0–1.7.0 window and 1.0.0–1.3.0 probes all pass, 1049 tests per version, and peer `>=1.0.0` matches the measured floor. AGENTS.md test counts and the armed-boundary notes were updated accordingly.
