# Changelog

Notable, user-visible changes to `@andares/pi-toolkits`. After an upgrade, the
first interactive `pi` start shows the sections between the version you last ran
and the one just installed, once. This file keeps the full history.

Before releasing, add top-level `- ` bullets under `## Unreleased`. `pnpm release`
renames that heading to the version being published and refuses an empty section
(`--skip-changelog` bypasses the gate).
## Unreleased

<!-- Notes for the next release go here; `pnpm release` renames this heading. -->

## 1.11.0 — 2027-01-02

- **ask-uat** — the acceptance page has a third tab, `Changelog`: it shows the current changelog files read-only next to a bilingual draft of notes written from clustered change records that no changelog covers yet; entries start selected and can be excluded one by one (struck through and greyed out), then saved into `## Unreleased`, `CHANGELOG.dev.md`, or an existing version section of `CHANGELOG.md` without touching the rest of the file.

## 1.10.0 — 2026-12-31

- **ask-uat** — each acceptance item can now be sent back on its own: press Send back in the note editor and that one item is delivered to the agent immediately as its own work order while the page stays open for the next item. The footer shows whether the main session is working or idle and no longer has a batch Continue button; a note saved with Hide note stays a draft with an inline Send back button. The message asks the main agent to run each fix in a background subagent and refuses blocking subagent waits or foreground launches while the acceptance page is active, then tells it to record the change and link the new evidence back to the rejected item.

## 1.9.0 — 2026-12-30

- **ask-spec / ask-talk** — both review footers now have a model button (left of `Send feedback` and left of `Continue`) that opens a picker above the bar: a fixed-height provider-grouped list of available models with favorites left out, above a Favorites section that sits right next to the button and scrolls on its own past 6 rows. Long model names fade out instead of ending in an ellipsis. Picking a model only changes the page until you submit, when the session switches to it first; if the switch fails, your feedback is still sent on the current model with a warning.

## 1.8.1 — 2026-12-28

- **host compatibility** — verified on every published pi release from 1.3.0 through 1.12.0; no runtime code changes were needed, and the minimum supported host is now pi 1.3.0.

## 1.8.0 — 2026-12-23

- **ask-uat** — `Shipped this round` rows are now short module headlines (about 10 Chinese characters, at most 12) naming the module and what it roughly gained, fixed or changed, with the concrete highlights still behind a click; Regenerate applies the new wording to an existing round.
- **host compatibility** — verified on every published pi release from 1.2.0 through 1.11.0; no runtime code changes were needed, and the minimum supported host is now pi 1.2.0.

## 1.7.1 — 2026-12-18

- **ask-talk** — a "Spec mode" switch left of the footer composer starts spec review from Continue: off keeps the notes as a normal reply, on hands your annotations to the agent as the spec brief and names the spec file from the page title. The switch survives a page refresh and falls back to the plain Continue with a warning when spec mode cannot start.

## 1.7.0 — 2026-12-15

- **ask-uat** — the `Shipped this round` tab now reports by module: one row per module or area the round touched, phrased as a summary of what the module now does, its one or two core features, or the direction the batch moved in, with a few highlights behind a click instead of a flat list of every change. Rows without highlights keep the flat layout, and the header counts modules and highlights separately.

## 1.6.3 — 2026-12-12

- **host compatibility** — runs on pi 1.1.0 through 1.10.0; nothing in this package changed, the 1.10.0 host only refreshes the model it names in its own system prompt before extensions see it.

## 1.6.2 — 2026-12-11

- **ask-uat** — send-back notes are no longer saved on a timer: typing writes nothing, and the note is written once when you hide it, tick the item, withdraw the send-back, or press a terminal button. Characters no longer disappear and the caret no longer jumps to the end while you type.
- **host compatibility** — runs on pi 1.2.0 through 1.9.1; nothing in this package changed, the 1.9.1 host only names the current model inside its own system prompt.

## 1.6.1 — 2026-12-10

- **ask-uat** — `/ask-uat --clean` retires every unchecked (or reopened / sent-back) item and every unclustered change record, clears the shipped list, and opens the page on the cleaned queue; it asks for confirmation first and keeps accepted items.
- **host compatibility** — runs on pi 1.2.0 through 1.9.0; the model picker now shows each model's own short label (`preset`, `hf cache`) after its name, matching the 1.9.0 selector layout.

## 1.6.0 — 2026-12-09

- **ask-spec / ask-talk / ask-uat** — the browser editors now use pdeditor 0.5.2: initial values obey the character limit, programmatic updates no longer resurrect stale undo snapshots, content-height reads stay correct immediately after shrinking, and truncated values match what a form would submit.

## 1.5.0 — 2026-12-08

- **ask-talk** — the reply page has a Download button that writes the reply to `ask-talk-YYYY-MM-DD-HHmm.md`, with a header naming the session, model, time and size, and every note right under the block it annotates.
- **ask-uat** — the acceptance page has a second tab, `Shipped this round`: a two-column list of one-sentence features for the latest clustering batch, written by the agent at the end of clustering with related items merged (6–14 rows, never one per record). `Regenerate` rewrites it from the current items without touching the checklist, and `/ask-uat summary` does the same from the terminal with the page closed.
- **ask-uat** — the page is bilingual: `中文 / EN` in the header, or `/ask-uat --lang cn|en`, switches the copy, the dates and the language of the generated list. The choice is a `lang` event in the project ledger, so it survives restarts and travels with the repo; switching leaves existing sentences alone until the next generation.
- **ask-uat** — both tabs share one 1360px content width, so the header and the tab pill no longer move when you switch views; the checklist gains the space and the shipped list fits a round in two columns.
- **ask-spec / ask-talk / ask-uat** — every multi-line box on the browser pages (spec notes, reply notes, the composer, UAT send-back notes) is now a promptdown editor: PD syntax is highlighted while you type, `Enter` continues a list item (`-`) and keeps the indentation, `Tab`/`Shift+Tab` indent, `Esc` then `Tab` moves focus out, and `Cmd/Ctrl+Enter` still submits. Heights, borders, padding, focus rings, manual resize and the 72–180px send-back growth are unchanged; the pages send the same raw text as before.

## 1.4.1 — 2026-12-08

- **spec** — `/ask-spec --restore` resumes the unfinished review a lost session left behind: it finds this project's undecided (or sent-back) spec in the store, re-enters the phase, reopens the review page and sends a resume message that repeats the last feedback and tells the agent to continue instead of rewriting the spec. No unfinished review means a notice and nothing runs; several open a picker; approved reviews count as finished.
- **ask-talk** — `Continue` now works on the first click while the message box is expanded by a multi-line draft; the box used to collapse on blur before the release landed, which moved the button away from the pointer and swallowed the click.

## 1.4.0 — 2026-12-05

- **ask-uat** — the acceptance page now has an exit: `Close & exit` (top right) closes the page and leaves `/ask-uat` without sending anything, so you no longer have to run `/ask-uat off` in the terminal.
- **ask-uat** — every item can be sent back: `Send back` marks it rejected and opens a note that grows as you type (saved to the ledger as you type, at most 2000 characters). Rejected items show their note, whether it was delivered, and offer `Edit note` and `Reopen`.
- **ask-uat** — `Send feedback & continue` in the footer bar delivers every rejected note to the agent as one compact message (title, evidence records, your note; accepted/undecided counts only), then closes the page and leaves `/ask-uat`. A rejection without a note blocks Continue until text is added.
- **ask-uat** — ledger events `reject` / `unreject` / `send` (written by the page only): a reject clears a tick, a tick clears a rejection, and `send` marks which notes were delivered. Old toolkits keep reading the ledger without crashing (new event types are skipped); rejections written by a newer version simply stay invisible there.
- **host compatibility** — the supported pi range moves to `pi >= 1.1.0`, verified 1.1.0 through 1.8.0 (window 1.5–1.8 plus the 1.4/1.3/1.2/1.1 probes, every published version, full gate). Nothing in this plugin needed a code change for 1.8.0: the files it patches or mirrors are byte-identical, and `cycleModel` / `sendUserMessage` are untouched by 1.8.0's prompt-queue rework.

## 1.3.0 — 2026-12-02

- **permission** — `/ask-perm` asks far less for read-only shell work: a `curl` operand is treated as a URL (it was every `${H[@]}`-style array expansion), a literal `PI=/opt/pi; grep x "$PI/docs"` is resolved, `if`/`then`/`fi` and `{ … }` are structure instead of commands named `if`, `grep -o PATTERN` and `find … -o …` are no longer "output files", and `rm -f /tmp/snap*.txt` no longer counts as deleting a temp root. A copy (`cp`/`ln`/`scp`) now reads its source and writes only its destination, and a remote `host:path` is not a local path at all.
- **permission** — an unresolved output file is now fail-closed: `curl -o "$X"` and `sort -o "$X"` ask instead of being judged as a write to the working directory.
- **ask-uat** — the acceptance page is rebuilt in the bright-green visual language of the spec page: a progress head, a two-line queue notice, item cards with expandable test plans, a side rail with the current batch and retired records, and the evidence drawer. It also stops counting the directory README and `_`-prefixed drafts as change records.
- **ask-uat** — the queue now separates records that carry a behaviour sentence from old files that have none: a normal `/ask-uat` clusters only the former, and `/ask-uat legacy` includes the rest. Records whose `record_change` hint starts with `none:` leave the queue on their own, and `uat_item` can retire records by id without inventing an item for them.
- **ask-uat** — attaching an older record to an accepted item no longer reopens it; only a record newer than the tick does. Records retired either way are listed on the page, so a smaller queue never looks like lost work.

## 1.2.5 — 2026-11-30

- **ask-spec** — `/ask-spec` without arguments now arms the phase instead of starting it from an empty topic: the next message you send (multi-line, pasted, whole paragraphs) becomes the spec brief, and its first line names the draft file. Running the bare command again, or `/ask-spec off`, cancels before anything starts.
- **host compatibility** — the supported pi range moves to `pi >= 1.0.0`, verified 1.0.0 through 1.7.0 (window 1.4–1.7 plus the 1.3/1.2/1.1/1.0 probes, every published version, full gate). Nothing in this plugin needed a code change for 1.7.0; the keys and the mirrored compaction files are unchanged.

## 1.2.4 — 2026-11-28

- **ask-review / ask-spec** — the retired command spellings `/third-review` and `/ask-plan` are no longer registered; use `/ask-review` and `/ask-spec`. An autostart entry still spelled the old way is skipped with a warning instead of being sent to the model as chat.
- **spec** — a new note starts as `suggest` and the verdict pills read `suggest` / `must change` / `question`, so writing the everyday note no longer means undoing a default of `must change`.
- **release** — `pnpm release` now validates every release material before it runs a single gate: uncommitted work, an empty `## Unreleased`, a `package.json` without `CHANGELOG.md`, or a tag that already exists for the target version each stop it in seconds with a list of what to fix, instead of surfacing after the two-minute test run.
- **changelog** — released sections no longer keep the "notes for the next release go here" comment that used to be promoted along with them.

## 1.2.3 — 2026-11-26

- **spec/talk** — the contents panel keeps every heading row at its full height (a document with ~19 headings no longer squashes the rows into each other) and scrolls to the section you are reading when it opens.
- **talk** — when a new reply replaces the snapshot, a draft still waiting to be saved belongs to the old reply and is dropped, so it no longer lands in the new one.
- **release** — `pnpm release` reports a failed remote-tag probe as unknown with recovery steps instead of calling the tag missing, and every child process it spawns directly now has a deadline.

## 1.2.2 — 2026-11-26

- **release** — `pnpm release` now treats a green `publish` workflow run as the release's success criterion and stops there: no more polling npm for the version and its attestation, just a summary with the tag, the run URL, the Release URL and a package-page link. Every child process it spawns has a deadline (ssh included), so the wait can no longer sit silently on a dead connection.
- **quit-guard** — removed: `/quit-guard`, its settings file and the hang reports are gone. Force-exiting a hung shutdown never fixed the hang and hid the real cause, so pi is left to hang instead.

## 1.2.1 — 2026-11-26

- **spec/talk** — both pages have a confirmed **Close** action that stops the review server without sending a decision or a reply, including a closed-state fallback when the server is already gone.

## 1.2.0 — 2026-11-26

- **talk** — `/ask-talk` opens the agent's last reply in the review page: one note per block plus a composer, and `Continue` sends just the notes and your message back — the reply itself is not re-quoted.
- **spec** — the review page gets a contents strip at the reading column's edge: point at it to open a heading index, click a heading to jump; it follows the section you are reading.
- **spec** — a `Back to top` button appears once the right-hand column has scrolled out of view, and stays above the footer.

## 1.1.0 — 2026-11-25

- **spec** — running `/ask-spec` without arguments while a spec review is active now leaves the phase; `/ask-spec off` still works.
- **spec** — after feedback, the next submitted revision starts a new review server and opens a new window instead of printing a dead URL; reopening a closed review restarts it, and the revision history is preserved.
- **keep** — `/keep-quit` marks the current session unfinished and quits in one step; `/keep-load` lists that backlog, already-loaded rows dimmed but still selectable, and `/keep-drop` (or `ctrl+r` in the list) removes one.
- **keep** — the next interactive start reports how many kept sessions are still unloaded (`2 not loaded · /keep-load`).
- **keep** — a loaded session begins with the note you left at quit time, delivered as a message the model can read without triggering a turn.
- **keep** — the backlog is an append-only ledger: two pi processes can write at once, and a `load` left behind by a killed process is repaired on the next read.

## 1.0.2 — 2026-11-24

- **host compatibility** — verified against every published pi release from 0.99.0 through 1.6.0 (window 1.3–1.6); the declared range stays `pi >= 0.99.0` with no upper bound, and the package loads cleanly on 1.6.0.

## 1.0.1 — 2026-11-17

- **ask-spec** — the browser review command is now `/ask-spec` (`/ask-plan` still works as an alias), the submit tool is `spec_submit`, and an untitled review defaults to `specs/spec.md` instead of `specs/plan.md`.
- **spec review page** — a new two-column page: warm paper/rose palette, the spec on the left, revision stats and a clickable annotation index on the right; global notes stay visible above the blocks.
- **spec review page** — the decision bar now carries *Only changed* and *Global notes* on the left and the total note count in the middle, with the explanatory footer text removed.
- **ask-spec** — existing `<agent-dir>/ask-plan/` review histories are migrated to `<agent-dir>/ask-spec/` on first use.

## 1.0.0 — 2026-11-15

- **quit-guard** — a forced exit can no longer be defeated by a deadlock inside `process.exit` itself: after the report is written, a same-loop SIGKILL timer and then an independent worker thread guarantee the process ends (real hang observed 2026-11-13, process stuck 18 min with the pty already deleted).
- **quit-guard** — a new arm-time watchdog thread covers shutdown deadlocks that kill the main event loop *before* the fire deadline: the main loop beats a 1 Hz heartbeat, and a worker that sees it stop restores the terminal, writes a `quit-hang-*-thread.json` report and SIGKILLs; healthy quits, TUI restarts and Ctrl+Z resume are unaffected.
- **ask-init** — re-running it now compares the project's framework text with the installed version, repairs missing or stale framework-owned files when safe, and says explicitly when nothing needs changing; hand-edited files stay untouched.
- **ask-init** — the workflow marker matcher no longer mistakes inline examples or fenced snippets for the managed block; ambiguous marker pairs are reported and left untouched.
- **ask-init** — `refresh --adopt` takes ownership of framework files written by an older tool without a template anchor, after you review them; a normal refresh still leaves them alone.
- **ask** — phase guards: ask refuses to start on top of a plan review or the UAT page, a review exits ask mode and refuses while a plan is under review, and `/ask-init` refuses mutating runs while another phase owns the tree.
- **init** — the audit now distinguishes a stale framework file from a hand edit, reports a missing workflow block, and treats bare legacy paths as a warning once the legacy directories are gone.

## 0.14.0 — 2026-11-13

- **whats-new** — the first interactive `pi` start after an upgrade shows what changed since the version you last ran, once, without registering a slash command.
- **permission** — fewer false-positive prompts for quoted grep patterns, literal shell loops, `env`, `curl` data flags and read-only container inspection; multi-line commands are now split correctly.

## 0.13.0 — 2026-11-12

- `/ask-plan` — plan first, review in the browser, then implement: research the task, write a spec, annotate it paragraph by paragraph in a local page, and only get permission to code after approval.
- `/ask-uat` and the `record_change` tool — change records are clustered into user-facing acceptance items and ticked off on a local page, so "shipped but not verified" is visible instead of implied.
- `/ask-init refresh` — refresh the framework-owned files of an already-adopted project in place (idempotent, safe).
- Releases are published by GitHub Actions with npm trusted publishing and carry a provenance attestation.

## 0.12.3 — 2026-11-10

- quit-guard also arms on a quit event, so a signal-triggered shutdown that hangs before the TUI teardown is still forced out — with the terminal restored first.
- The watchdog deadline defaults to 8 s (was 10 s); `/quit-guard <ms>` still overrides it.

## 0.12.0 — 2026-11-06

- `/quit-guard` — force-exit a hung interactive shutdown and give the shell prompt back; a JSON hang report is written first when the deadline passes.
- Every runtime-facing string is in English.

## 0.11.0 — 2026-10-26

- `/ask-init` — install or adopt the agent memory framework (`AGENTS.md`, `specs/`, `.agents/`) with a snapshot, a coverage table, and a later drift audit.

## 0.10.0 — 2026-10-24

- permission — a capped rolling JSONL approval log records each ask, its parsed units and your answer; `pnpm approval-report` turns it into rule candidates.








