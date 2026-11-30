# 2026-11-30T11:17+08:00 — Follow pi 1.7.0 (window 1.4–1.7, floor 1.0.0) and arm /ask-spec from the next message

`pnpm add -D @earendil-works/pi-{ai,coding-agent,tui}@^1.7.0`, then the policy run:

- `pnpm typecheck` green; `pnpm test` 61 files / 1045 tests green.
- `pnpm check:compat` (window 4 + probe 4): window **1.4.0, 1.5.0, 1.5.1, 1.5.2, 1.6.0, 1.6.1, 1.7.0** all pass,
  probe **1.3.0 / 1.2.0 / 1.1.0 / 1.0.0–1.0.4** all pass, every version 1045 tests. Public floor **1.0.0**
  (0.99.x left the probe budget this round and is no longer claimed), peer `>=1.0.0`; a `--skip-tests`
  rerun confirms `peer == >=1.0.0` matches the measured floor.
- dist drift (`npm pack` 1.6.1 vs 1.7.0): `keybindings.js`, `model-selector.js`, `agent-session.js`,
  `compaction/utils.js`, `extensions/types.d.ts`, `agent-session-runtime.js`, `extensions/runner.js`,
  `resource-loader.js`, and pi-tui `select-list.js` / `tui-alt-screen.js` / `keybindings.js` are byte-identical
  → the favorites patches, the autostart dispatch path, the compact mirror and the key table need nothing.
  Only two tracked files changed: `compaction.js` (bashExecution with `excludeFromContext` counts 0 tokens —
  host-internal estimator, we only receive `tokensBefore`) and `usage-totals.js` (`imageOutput` joins
  `combineUsage`, which we import from the host). pi-tui `settings-list.js` only rewrote its hint line.
- `interactive-mode.js` changed 101 lines, none of them ours: install telemetry removed, OSC 7577 resume
  reporter, `--agent-dir`, models.json error handling; shutdown chain unchanged.
- Keys: `pnpm check:keybindings` (plus `ctrl+r` candidate audit) reports no upstream conflict.
  Note: the tmux-based press test could not deliver the legacy `ESC + ctrl-Y` pair to the app, so the
  real-machine press for `ctrl+alt+y` was not reproduced this round; the host's binding table and
  dispatch files are byte-identical to 1.6.1, where it was verified by hand.
- Smoke: `pi -p --no-extensions -e ./src/index.ts --tools ''` → `OK`, exit 0.

Fixed one flaky test found by this matrix run: `scripts/lib/ci-publish.test.mjs` "times out when nothing ever
happens" fell through to the real `findWorkflowRun`, so it called api.github.com on every (fake) tick and
blew vitest's 30 s timeout under four concurrent sandboxes — it now injects `findWorkflowRun: () => undefined`.

## ask-spec: bare command arms, the next message is the brief

Motivation: a command argument cannot carry newlines and cannot hold a complex requirement; using it that way
has broken in practice. `/ask-spec` with no arguments now sets `armedForBrief` only (no gates, no tool change,
no permission change, nothing sent), and `pi.on("input")` turns the next operator message into the kickoff —
`buildSpecKickoffFromBrief` embeds the requirement verbatim under `## Operator's requirement`, plus
`Target file: specs/<slug>.md` — while `enterPhase()` (extracted from the command path) switches the phase on
in the same tick, so `before_agent_start` already injects the banner and asserts `spec_submit` for that turn.
The message is transformed, not swallowed and re-sent: one user message, images preserved.

Boundaries: `/`-prefixed text and `source: "extension"` messages are not consumed (autostart dispatches its
command list through `sendUserMessage`), `session_start` with a different session id and `session_shutdown`
drop the armed state, and the bare command or `off` cancels with a notify. `specTitleFromBrief` takes the first
non-empty, non-fenced line, strips heading/list markers, and `specSlug` caps it at 40 chars (fallback `spec`).
`pi.on("input")` and `InputEventResult.transform` exist in 1.0.4 and 1.3.0's `types.d.ts`, so the floor is not
raised by this feature.

Verified: 10 new tests in `spec/index.test.ts` (`armed bare command`) and 2 in `prompt.test.ts`; real pi 1.7.0
in tmux with a throwaway agent dir — `/ask-spec` → "ask-spec: armed …", pasted a multi-line brief, submitted →
"ask-spec: reviewing. Write the spec to specs/ename-the-widget-cache.md" with the footer showing `perm i:A/A o:A/a`
(the slug came from the mangled first line of the paste), and `/ask-spec` again → "pending requirement cancelled."
The turn itself stopped at "No API key found" because that temp agent dir has no credentials, which is the
expected end of the probe.
