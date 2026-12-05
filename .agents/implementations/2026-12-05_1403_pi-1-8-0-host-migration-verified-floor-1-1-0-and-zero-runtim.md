# 2026-12-05T14:03+08:00 — pi 1.8.0 host migration: verified floor 1.1.0 and zero runtime adaptation

Version-window migration to pi 1.8.0, including the follow-up review fixes.

## Migration evidence

- Dev dependencies moved from 1.7.0 to 1.8.0 (`pi-ai`, `pi-coding-agent`, `pi-tui`) with the lockfile updated; `package.json` peer is now `@earendil-works/pi-coding-agent >=1.1.0` with no upper bound.
- Final `pnpm check:compat` matrix: mandatory window 1.5.0/1.5.1/1.5.2/1.6.0/1.6.1/1.7.0/1.8.0 all pass; backward probes 1.4.0/1.3.0/1.2.0/1.1.0 all pass. Every sandbox ran install, typecheck, 1101 tests and keybindings. Public floor = 1.1.0 and matches the peer declaration. 1.0.x was green in the previous round but is outside this round's probe budget, so it is no longer advertised.
- Actual `npm pack` tarballs for pi-coding-agent and pi-tui 1.7.0/1.8.0 were unpacked and diffed during review. compaction.js, compaction/utils.js, usage-totals.js, model-selector.js and resource-loader.js are byte-identical. core keybindings.js only switches to the shared isWSL helper. cycleModel/sendUserMessage/_tryExecuteExtensionCommand and the other tracked agent-session functions are unchanged. The 1.8.0 prompt queue/auth rework, tree navigation, appendUsage API, terminal-lost handling and custom-session-dir propagation do not require plugin changes.
- Key audits: ctrl+a, ctrl+j, ctrl+alt+y all pass; keep's ctrl+r was additionally checked in review and remains the expected blue screen-scope note (app.session.rename), not a new conflict. Real pi 1.8.0 print and non-extension smoke both return OK.
- Fixed a matrix flake introduced by the new UAT route tests: `src/features/uat/server.test.ts` no longer passes `portAttempts: 1`, so concurrent compatibility sandboxes can walk to a free 47xx port instead of colliding with EADDRINUSE. The full matrix was green after this fix.

## Review follow-up

- Completed missing current-window evidence in AGENTS.md for autostart, keep, spec, uat and whats-new; refreshed stale per-version comments in autostart, compact and favorites.
- Verified the 1.8.0 main.js initial-runtime path is unchanged, preserving autostart's existing-session `startup` behavior; noted it in the source comment.
- README/README.zh-CN badges and Requirements now say pi >= 1.1.0, verified 1.1.0 through 1.8.0. AGENTS.md has the new window, probe, floor and per-file 1.8.0 conclusions. CHANGELOG.md has an Unreleased host-compatibility entry.
- Final local gates: `pnpm typecheck`, `pnpm test` (64 files / 1106 tests), `pnpm ui:typecheck`, `pnpm ui:build`, and `git diff --check` all pass.

Remaining operator action: real-machine key presses cannot be performed by the agent and remain a manual check. Release/commit was not requested and was not performed.
