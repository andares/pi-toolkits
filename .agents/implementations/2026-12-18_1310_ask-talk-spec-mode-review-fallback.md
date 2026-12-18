# 2026-12-18T13:10+08:00 — ask-talk: preserve Continue when spec-mode entry throws

Third-party review follow-up for the ask-talk Spec mode switch.

Fixed one confirmed message-loss bug in the new spec handoff: the HTTP Continue route accepts the request and marks the snapshot sent before `onContinue` runs, so an exception from `spec.enterFromTalk()` previously produced a successful page response without calling `sendUserMessage`, followed by an `ERR_HTTP_HEADERS_SENT` unhandled rejection from the shared error shell. The handoff is now isolated in `outgoingMessage()` with an exception fallback that warns and sends the original talk message. A regression test injects a throwing SpecControl and proves the plain message is sent once with a warning.

Also completed missing round material and test coverage:
- Documented the Spec mode switch in both README files.
- Added a real browser reload assertion for switch persistence (the previous tests only inspected the save request).
- Isolated the new toggle Playwright file on its own mock-server process. Its `/__reset` calls previously shared the global request log with concurrently running editor tests and caused one cross-file failure in the full suite.

Evidence: `pnpm typecheck` and `pnpm ui:typecheck` clean; `pnpm test` 70 files / 1229 tests green; `pnpm ui:test:browser` 23 tests green; `pnpm ui:check` green; targeted LSP diagnostics on the changed TypeScript files report zero errors. The exception regression failed before the fix with zero sent messages and the headers-sent unhandled rejection, and passes after it.
