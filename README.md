<!-- markdownlint-disable MD033 -->
<!-- Inline <a name> anchors keep the TOC targets stable and identical across README.md and README.zh-CN.md. -->
# ⚙️ @andares/pi-toolkits

**English** · [中文](README.zh-CN.md)

> Integrated toolkit extension for [pi](https://github.com/earendil-works/pi-coding-agent) — one package, growing new capabilities over time.

[![npm version](https://img.shields.io/npm/v/@andares/pi-toolkits?label=npm&logo=npm)](https://www.npmjs.com/package/@andares/pi-toolkits)
[![Pi package gallery](https://img.shields.io/badge/pi.dev-package%20gallery-6f42c1)](https://pi.dev/packages/@andares/pi-toolkits)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Package Manager](https://img.shields.io/badge/package%20manager-pnpm-orange?logo=pnpm)](https://pnpm.io)
[![pi >= 1.3](https://img.shields.io/badge/pi-%3E%3D1.3.0-blueviolet)](https://github.com/earendil-works/pi)
[![GitHub](https://img.shields.io/badge/github-andares%2Fpi--toolkits-181717?logo=github)](https://github.com/andares/pi-toolkits)

In a nutshell: thirteen ready-to-use capabilities — **read-only consult mode** `ask`, **session-scoped boundary permission** `ask-perm`, **model favorites** `favorites`, **prompt stash** `stash`, **third-party code review** `ask-review`, **dedicated compaction model** `compact-model`, **session startup automation** `autostart`, an **agent memory framework** `ask-init`, a **spec review in the browser** `ask-spec`, **reply notes in the browser** `ask-talk`, an **acceptance ledger with a browser page** `ask-uat`, a **session backlog for parallel work** `keep`, and **release notes on the first start after an upgrade** `whats-new` — with more to come.

**Requirements**: pi `>=1.3.0`. Every published pi release from 1.3.0 through 1.12.0 has been verified with the full gate (install → `tsc --noEmit` → full test suite → keybinding audit → hash compare of the host files this package patches), each in a sandbox with the whole `@earendil-works/*` family pinned to the version under test. There is no upper bound: newer releases are verified as they ship and the floor moves only when the measurement says so; `pnpm check:compat` reproduces the result. Note: pi ≥ 0.99 hosts require host-provided packages to be declared in `peerDependencies` with a `"*"` range — `@earendil-works/pi-tui` and `typebox` (the `scratchpad` tool builds a TypeBox schema) are declared that way; an installed copy in `dependencies` would make pi warn.

---

## 📦 Installation

<a name="install"></a>

```bash
# from npm (recommended) — also indexed in the official pi package gallery
# https://pi.dev/packages/@andares/pi-toolkits
pi install npm:@andares/pi-toolkits

# local development install
pi install .

# one-off session load, no install
pi -e ./src/index.ts
```

After installing, verify in any pi session:

- `/ask` → a grey `ask` status appears in the footer, `write`/`edit` are hard-disabled, and a `scratchpad` tool appears for throwaway notes
- `/model` (or `ctrl+l`) → a favorites hint line appears at the top of the selector; `ctrl+A` on the selected model → it turns bold bright yellow and the favorites counter goes up (this step is also the real-machine keypress check — see Keybindings)
- press `ctrl+alt+y` in the input box → the current prompt is stashed and the input box is cleared
- after finishing a development task, type `/ask-review` → switches to the review model and runs check + fix
- `/compact-model`, pick a cheap fast model → from then on both `/compact` and auto-compaction summarize with it (a grey `compact` status appears in the footer)

---

## 📚 Contents

- [Installation](#install)
- [Features at a glance](#features)
  - [🛡️ ask — read-only consult mode](#ask)
  - [🔐 permission — session-scoped boundary checks](#permission)
  - [⭐ favorites — model favorites](#favorites)
  - [📥 stash — prompt stash](#stash)
  - [🔎 review — third-party code review](#review)
  - [🗜️ compact — dedicated compaction model](#compact)
  - [🚀 autostart — session startup automation](#autostart)
  - [🧠 init — agent memory framework](#init)
  - [🧷 keep — session backlog](#keep)
  - [🆕 whats-new — release notes after an upgrade](#whats-new)
- [Development](#development)
- [Contributing](#contributing)
- [License](#license)

---

## ✨ Features at a glance

<a name="features"></a>

| Feature | Entry point | One-line description |
| --- | --- | --- |
| 🛡️ **ask** read-only consult mode | `/ask` | enter consult mode: `write`/`edit`/`powershell` hard-disabled, `bash` runs in a read-only sandbox, `grep`/`find`/`ls` activated, and `scratchpad` allowed to write throwaway notes into the session's temp directory |
| 🔐 **permission** session-scoped boundary checks | `/ask-perm` | four in/out × read/write modes, off by default and never persisted; outside writes ask, credentials are denied, destructive commands always ask; composes with `/ask`; a capped JSONL approval log feeds later rule mining |
| ⭐ **favorites** model favorites | `ctrl+A` / `ctrl+J` inside `/model` | favorite the models you use most (marked in bold bright yellow), `ctrl+p` cycles only among favorites |
| 📥 **stash** prompt stash | `ctrl+alt+y` | a stash slot for one prompt: press to swap, press twice to stash and clear the input box |
| 🔎 **review** third-party code review | `/ask-review` | summon the configured review model to check + fix the task just finished, focusing on "is this round's requirement implemented / is anything missing / is anything wrong" |
| 🧭 **spec** browser-reviewed specs | `/ask-spec` | research first, write a spec, review it in your browser paragraph by paragraph, annotate block by block, then implement only after approval |
| 💬 **talk** reply notes | `/ask-talk` | annotate the agent's last reply in the browser — one note per block plus one message — and send it back as a single short message instead of re-quoting the answer |
| ✅ **uat** acceptance ledger | `/ask-uat` | after `/ask-init`: cluster pending change records into user-facing acceptance items, tick them off on a page (append-only ledger, no submit), and see what shipped without being verified |
| 🗜️ **compact** dedicated compaction model | `/compact-model` | give `/compact` and auto-compact a cheap fast model to summarize with, leaving the main model free to focus on the conversation; zero overhead when unconfigured, falls back to pi's default on any failure |
| 🚀 **autostart** session startup automation | `.pi/autostart.toml` | declare slash commands to run automatically at session start, per project (first use case: mounting multi-repo directories with `/add-dir`); never runs in untrusted directories, unregistered commands are skipped instead of being sent to the model |
| 🧠 **init** agent memory framework | `/ask-init` | install or adopt a fixed memory layout (`AGENTS.md` + `specs/` + `.agents/memory` + `.agents/implementations`), migrate an existing one with a snapshot and a coverage table, then audit/refresh it for drift, budgets and duplicated facts |
| 🧷 **keep** session backlog | `/keep-quit` · `/keep-load` · `/keep-drop` | mark a session unfinished as you quit, reopen the backlog next time (loaded rows dimmed but still selectable), drop what you finished; an append-only ledger, no lock and no host session listing |
| 🆕 **whats-new** release notes after an upgrade | automatic | the first `pi` start after an upgrade shows what changed since the version you last ran, once; no slash command or other global namespace is claimed |

---

## 🛡️ ask — read-only consult mode

<a name="ask"></a>

Enter with `/ask` (press it again to exit). Meant for the case where you only want to "ask questions and read code": the model may not change the project, but it is not starved of a place to think.

Ask is standalone (no `/ask-init` needed). If a spec review or the UAT page is active, leave it first — ask refuses to start on top of another phase rather than promise a read-only surface another feature will re-open.

**While active**:

- **Project writes stay mechanically impossible** — `write` / `edit` / `powershell` are removed from the active tool set, so pi rejects calls to inactive tools outright ("Tool not found"); the gate blocks them again as defence in depth
- **One write channel: `scratchpad`** — a tool that takes a *relative* note name (`plan.md`, `notes/api.md`) and can only reach `<os.tmpdir()>/pi-ask/<session-id>`. It is registered inactive (`defaultActive: false`) and activated only in ask mode, so its declaration and its "notes are not deliverables" guidelines are part of the request exactly when they apply. Notes are capped at 256 KiB each, a pre-existing symlinked path component is refused, and nothing written there is ever executed — the bash sandbox needs no write allowance at all. On a host with no writable temp dir the tool stays inactive and the mode degrades to the old fully read-only behaviour (the entry notice says so instead of half-opening the mode)
- **Read-only helper tools activated** — `grep` / `find` / `ls` (registered by pi but inactive by default) are switched on for the duration, so the model gets proper search tools instead of bash-only search; the entry snapshot is restored exactly on exit
- **`bash` kept, but sandboxed to read-only** — shell tokenization, per-segment validation plus write-intent detection. Allowed beyond the obvious readers: git archaeology (`blame`, `grep`, `rev-parse`, `describe`, `shortlog`, `reflog show`, `stash list`, `tag -l`, `cat-file`, ...), package metadata queries (`pnpm view`, `pip show/list`, `python -m json.tool`) and network reads through `curl -s <url>` / `wget -O - <url>`. Still blocked: redirections, `tee`, `dd`, `sed -i`, installs/builds, git mutations, command substitution, command runners (`find -exec`, `git grep -O`, `rg --pre`), and every write target (`curl -o`, `wget -O file`, `git diff --output=`, `tree -o`). Heuristic, not a security boundary
- **A short system-prompt banner** — three lines: consult only, the scratch channel, the exit path. The bash allowlist is deliberately *not* restated there: the sandbox enforces it and a rejection names the allowed alternative, so that detail costs tokens only on the turn it is needed (the old banner restated it on every request, ~300 tokens). The banner carries no path and no timestamp, so it stays byte-identical for the session and remains a cacheable prefix
- **Rejections point at the next step** — a blocked `write` / `edit` names `scratchpad` for throwaway notes and `/ask` for a real change; a blocked redirect says the same instead of only "cannot write"
- **Grey `ask` footer status** — a permanent reminder that consult mode is on

**Scratch lifecycle**: one directory per session under the OS temp dir (`os.tmpdir()`, so Windows `%TEMP%` works too), created on entry and kept on exit — a resumed session finds its notes again, and an in-process session switch (/new, /resume, fork) rebinds the directory to the new session id. Directories older than seven days are removed when a session enters ask mode. The ON notice prints the path; nothing in it is part of the project and it never shows up in `git status`.

**Exit**: press `/ask` again; the tool-set snapshot taken on entry is fully restored (scratch tool and read-only helpers included).

---

## 🔐 permission — session-scoped boundary checks

<a name="permission"></a>

`/ask-perm` turns on boundary checks for the **current session only**. Every piece of state — the on/off flag, the four modes, the session grants — lives in the extension's memory and is never persisted: the feature is off by default and leaves no status behind when disabled. Toggling it on can never silently follow you into the next session. Separately, decisions worth keeping are appended to a capped local **approval log** for later rule mining (see below); it is write-only telemetry and is never consulted while deciding.

**Enable**

- `/ask-perm` — opens the mode panel. The first row applies on Enter; the four rows cycle with space. Cursor starts at the top, so `/ask-perm` + Enter enables the defaults.
- `/ask-perm allow allow allow ask` — positional form (`in-read in-write out-read out-write`), enables immediately without a dialog. Missing arguments fall back to the defaults. This is the form autostart uses.
- `/ask-perm` again — turns it off.

Repeating the argument form with the modes already in force is a **no-op**: no second "ON" notice and no loss of the session grants collected so far. Changing any mode records the change and clears those grants, because they were made under the old policy.

**Defaults**: in-project read/write allowed, outside read allowed, outside write asks — except writes under the OS temp root, which are scratch space and pass directly. An explicit `out write = deny` still denies them.

| Scope | reads | writes / exec |
| --- | --- | --- |
| inside the project (working directory + `/add-dir` directories) | `in read` | `in write` |
| outside the project | `out read` | `out write` |

`exec` is folded into `write`: any command that changes state counts as a write.

**Temporary write zone**: a write outside the project but under the OS temp root (`os.tmpdir()`, `/var/tmp`, `/dev/shm`) is allowed without a dialog when `out write` is `ask` (the audit layer is `temp`). `/tmp` is shared scratch space, so this is a convenience rule, not an isolation boundary; deleting a temp root itself (`rm -rf /tmp`) still hits the destructive table.

**What is inspected**

- **bash** is decomposed into simple commands — `&&`, `||`, `;`, pipes, `$(…)`, backticks, `bash -c`, `eval`, the common indirection wrappers (`sudo`, `env`, `xargs`, `find -exec`, …), heredocs — and judged per command. `cd` folds into the commands after it; the strictest result wins, so `cd /tmp && rm x` cannot ride on the first segment.
- **path-bearing tools** (`read` / `write` / `edit` / `grep` / `find` / `ls`) are judged by their own path; every other tool is judged by the working directory.
- **unresolvable input** — a non-literal `cd` or `git -C`, an unknown shell variable in a path, an unterminated heredoc or substitution — is asked about regardless of mode (fail closed), never guessed. Two shapes are *not* paths: a `curl` operand is a URL (`curl "$API/list"` asks nothing) and `host:path` on `scp`/`sftp`/`rsync` is a path on the other machine. A file flag is still a target, and an unresolved one is fail-closed (`curl -o "$X"`, `sort -o "$X"`).
- **literal assignments and for-loops** — `PI=/opt/pi; grep x "$PI/docs"` and `for f in a b; do grep x "$f"; done` are expanded with the literal values, because that is what bash does. An assignment is only substituted inside a plain sequential command: one behind `&&`/`||`, inside a pipeline, a subshell, a loop body, an `if`/`case` block, or a command that calls `read`/`eval`/`source`/`export`/`unset`/… keeps every `$VAR` fail-closed, as does a non-literal value (`$(…)`, globs with whitespace). Newlines separate commands (`ls⏎rm x` is two commands, not one), and a backslash-newline is a line continuation.
- **shell structure is not a command** — `if`/`then`/`fi`, `while`, `!`, `[[ ]]` and the grouping braces `{` `}` are stripped at segment edges, so a read-only `if [ -d "$d/x" ]; then echo "$d"; fi` inside a loop no longer parses as a write named `if`.
- **patterns and flags are not paths** — the first positional operand of `grep`/`rg`/`ag` is the pattern (`grep -n '</div>\s*$' file` asks nothing), `$` at the end of a quoted string is literal, and `-o` means "output file" only for the commands that define it that way: `find … -o -name x` and `grep -o PATTERN` are reads, `sort -o out.txt` and `docker compose config --output f` are writes.
- **globs and copies** — a glob resolves to its literal prefix (`/tmp/snap*.txt` → `/tmp/snap`), not to the containing directory, so an ordinary `rm -f /tmp/snap*.txt` is not "deleting a temp root" while `rm -rf /tmp/*` still is. A copy reads its sources and writes one destination (`cp`/`ln`/`install`/`rsync`/`scp`, `-t DIR` included); `mv` stays a write on both ends because it removes the source, as do `rsync --remove-source-files` and every operand of `install -d`.
- **`git -C <dir>`** is resolved like a local `cd`: relative path arguments (and the repository) are judged against `<dir>`, not the working directory.
- **device sinks and data arguments** — `/dev/null`, `/dev/stdout` and `/dev/stderr` are never boundary targets, whether written as a redirect (`cmd > /dev/null`) or an operand (`curl -o /dev/null`); the arguments of `echo` / `printf` are data, not paths, as are declared data flags such as `curl -w` / `-H` / `-d`. Unresolved input and output redirects both stay fail-closed.
- **container inspection** — `docker`/`podman` subcommands that only inspect (`ps`, `logs`, `inspect`, `images`, `compose ps/logs/config`, …) are reads; `exec`, `run`, `rm`, `build` and everything unlisted stay writes.

**Answers**: `a` allow once · `s` allow this directory for the session · `d` deny · `f` deny this directory for the session. Session grants are kept in memory as `(read|write, directory)`, matched by containment, and cleared when the mode is turned off or the session ends. A session grant outranks the destructive table — once you have allowed an operation for the session, repeating it does not ask again. A command the parser cannot resolve is granted by its exact text instead, so repeating the same opaque command does not ask again.

**Fixed safety tables** (independent of the four modes):

- **credentials are denied in every mode** — `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.pi/agent/auth*.json`, `.env` files (templates excepted). Without this, `out read = allow` would hand out `~/.ssh/id_rsa`.
- **destructive commands always ask** — `rm` of `/`, the home directory, the working directory, or a temp root (`/tmp`, `/var/tmp`, `/dev/shm`); `git reset --hard`; `git clean -f`; `git push --force`; package `publish`; `dd` to a raw device; `mkfs*`; shutdown/reboot; `chmod -R 777`; anything through `sudo`. Scope alone cannot express "destructive".

**Approval log** (write-only telemetry, on by default)

Every decision worth keeping becomes one JSON object per line (JSONL) in `~/.pi/agent/approval-log/audit-NNNNNN.jsonl`. The policy never reads the log: deleting it or making the directory read-only changes no verdict.

- **Scope**: blocks from `/ask` mode are approval decisions too, so they are recorded as well (with the gate name and the model-facing reason).
- **What is recorded**: interactive asks (the exact dialog lines, the bash decomposition, the chosen answer, the grant and its latency), automatic denials and blocks, session-grant allows, `/ask-perm` mode changes, and one `session` summary with call/ask/block counters. Plain mode-allowed `read`/`grep` calls are skipped by default so the ring buffer is not buried in noise; `PI_APPROVAL_LOG=all` also logs plain mode-allowed calls, `PI_APPROVAL_LOG=off` disables the log.
- **Rotation**: 1000 records **or** 8 MiB per file, at most 10 files; creating an 11th deletes the lowest-numbered one. Typical retention is 15–30 MB (hard ceiling 80 MB) and roughly the last 10,000 records.
- **Fidelity**: the four modes, session roots, tool call, every command unit (including `opaque` units and parser notes), each target's canonical path / effect / in-or-out scope, the deciding rule layer, the dialog lines, the answer and the resulting grant. `write`/`edit` file **contents are never logged** (only path and byte count); bearer tokens, `token=`/`password=`, URL credentials and known key prefixes are redacted.
- **Failure and privacy**: directory `0700`, files `0600`, local only, safe to delete at any time. A logging failure is reported once and swallowed — the verdict path never fails because the log is unavailable. `PI_APPROVAL_LOG_DIR` relocates the directory.

```bash
# focus on the prompts that became session grants
jq -r 'select(.event=="ask" and .answer.choice=="allow-session")
       | [.ts,.tool,.verdict.target,.input.command] | @tsv' \
  ~/.pi/agent/approval-log/*.jsonl

# target roots × answers — the shortest path to a "safe temp dir" rule
jq -r 'select(.event=="ask") | [.verdict.grantRoot,.answer.choice] | @tsv' \
  ~/.pi/agent/approval-log/*.jsonl | sort | uniq -c | sort -rn

# parser gaps (opaque units) worth teaching units.ts
jq -r 'select(.event=="ask") | .units[] | select(.opaque) | [.command,.note] | @tsv' \
  ~/.pi/agent/approval-log/*.jsonl | sort | uniq -c | sort -rn
```

See the repository's `pnpm approval-report` for a read-only summary (answer mix, target roots, rule candidates, opaque gaps, playwright patterns).

**Composition with `/ask`**: the two features are independent gates on one bus. Each answers only its own question — ask: "does this mutate?", permission: "does this cross the boundary?" — and either can block. Ask mode still denies credential reads, and permission still applies while the read-only sandbox is active. Neither feature needs to know the other exists. The one exception is ask's `scratchpad`: that tool is self-jailed (relative names only, one temp directory), so ask marks it while active and permission skips the boundary dialog that would otherwise fire for an "outside write" on every note.

**Enable it for every session** (the state itself is never persisted — this is the opt-in; the audit log is independent and on by default):

```toml
# <project>/.pi/autostart.toml, or <agent-dir>/autostart.toml for all projects
[command]
run = ["/ask-perm allow allow allow ask"]
```

> **Implementation notes**: a new session resets the state on `session_start` (a repeated emission for the same session keeps it); the footer shows `perm i:A/A o:A/ask` while on (`A` allow, `a` ask, `D` deny). Subagent sessions start with their own state and do not inherit the parent's mode — when child sessions must be gated too, enable it through the project's autostart file. The approval log is appended by the gate bus (asks/blocks/session summaries) and by the permission gate (mode changes and session-grant allows); the writer is lazy, keeps no state across processes, and never participates in a decision. POSIX hosts (Linux / macOS / WSL) are the tested target; native Windows Git-Bash path spellings are approximated, not verified. bash decomposition uses `shell-quote`; unknown variables expand to a sentinel that makes the unit ask instead of silently becoming an empty path. Added directories are read from pi-add-dir's session entry (`add-dir:state`). Heuristic, not a sandbox: project-internal destructive commands are covered by the fixed table, not by a sandbox. Known blind spots, all on the **read** side (reads never write, so the four modes' write side is unaffected): a read command's bare filename operand (`cat notes.txt`) is not a target, so with `out read = ask` only absolute-path-shaped operands are questioned; a `curl` URL is never opened as a file, so only its `-o`/`-D`/`-c` flags are judged; and a remote `host:path` is somebody else's filesystem.

---

## ⭐ favorites — model favorites

<a name="favorites"></a>

Mark the models you use often so that model switching "sticks" to them. Favorites are **persisted globally, across sessions and projects**.

**Inside the `/model` selector** (open it with `/model` or `ctrl+l`):

- The top hint line shows the keys and the current filter state
- `ctrl+A` — toggle the favorite flag on the currently selected model; favorite models are rendered in **bold bright yellow**
- `ctrl+J` — toggle the "show only favorite models" filter (composable with the built-in search)

**Model cycling**: as long as ≥1 favorite exists, `ctrl+p` / `ctrl+shift+p` cycle **only among favorite models**. When the current model is not a favorite, `ctrl+p` jumps to the first favorite and `ctrl+shift+p` to the last; with exactly one favorite it stays put (`Only one model available`). `ctrl+l` / `/model` always allow picking any model freely, favorites or not. Set `"cycleOnlyFavorites": false` in the state file to restore full cycling.

**State file**: `<agent-dir>/pi-toolkits-favorites.json` (defaults to `~/.pi/agent/`, the same directory as the auto-naming-session config):

```json
{
  "favorites": ["anthropic/claude-sonnet-4"],
  "config": { "cycleOnlyFavorites": true }
}
```

The `/favorites` command lists the current favorites and the cycling mode.

> **Implementation notes**: pi's `app.model.cycleForward` (`ctrl+p`) and `cycleBackward` are **reserved keybindings** that extension shortcuts cannot override; extension shortcuts also only fire while the editor is focused. This feature therefore rebinds nothing; instead it patches two built-in prototypes at runtime (version-guarded, idempotent under `/reload`): `ModelSelectorComponent` (hint line, `ctrl+A`/`ctrl+J`, bright-yellow rendering, favorites-only filter — the keys are consumed only inside the selector, so in the editor `ctrl+j` still inserts a newline) and `AgentSession.cycleModel` (favorites-only cycling). If a pi upgrade makes the patch inapplicable, it warns and degrades gracefully without affecting the other features.
>
> **Why `ctrl+A` and not `ctrl+F`**: since pi 1.0 the default `tuiMode` is `fullscreen` (0.87–0.99 defaulted to `regular`), and on Windows/WSL the host resolves `tui.altScreen.search` to `ctrl+f`; `TuiAltScreen.handleViewportInput()` checks that binding **before** handing input to the focused overlay, so `ctrl+f` opened the transcript search instead of reaching the selector. An interim pick, `ctrl+alt+f`, was clean at the pi layer but turned out to be grabbed by a Windows screenshot tool — a key free in the host table is not necessarily free on the machine. The final pick takes a letter from "favorite" and audits each: `v` is Windows Terminal's paste, `o`/`r`/`t` are host app actions, `i` is byte-identical to Tab (the selector's scope toggle), `e` works but carries no mnemonic; `a` only shadows the search box's jump-to-line-start, reads as *add favorite*, and nothing upstream of the selector claims it. Full audit: `src/features/favorites/constants.ts` and `pnpm check:keybindings`.

---

## 📥 stash — prompt stash

<a name="stash"></a>

One hotkey plus one stash slot, shuffling between "the prompt I am writing" and "the prompt I stashed": park a prompt to one side, free the input box for a new one, and take the old one back when you need it.

| Action | Effect |
| --- | --- |
| Press `ctrl+alt+y` once | current prompt → stash; stashed content → input box (**swap**) |
| Press again after a while | **toggle back and forth** between the two prompts |
| Press twice **within 400ms** | current prompt goes to the stash + **input box is cleared** (the old stash is discarded), so you can start writing the new prompt right away; later press once to take it back |

When the stash is empty, a single press means "stash + clear". The stash is **in-process memory and never written to disk** (prompts may contain sensitive content); `/new` switches sessions without clearing the stash, `/reload` clears it. While a selector (`/model`, `/tree`, …) is open the key does nothing (focus is on the component, not the editor).

**Why `ctrl+alt+y`** (the conclusion of a four-layer compatibility survey):

| Layer | Status | Notes |
| --- | --- | --- |
| pi keybindings | ✅ | no default `ctrl+alt+<letter>` binding; extension shortcuts are dispatched first inside the editor |
| Linux terminals | ✅ | `alt` is encoded as an ESC prefix (`ctrl+alt+y` = `ESC + ctrl+y`), distinguishable without the kitty protocol |
| Windows Terminal | ✅ | no default `ctrl+alt` binding |
| Windows OS | ✅ | only `ctrl+alt+del` is reserved system-wide |

**Rejected candidates**: `ctrl+shift+<letter>` — terminal emulators on both Linux and Windows grab copy/paste/tabs; and on terminals without the kitty protocol it collapses into `ctrl+<letter>` (`ctrl+shift+m` is Enter, which would submit the prompt immediately — dangerous). Plain `ctrl+<letter>` — pi occupies almost all of them, and the only free one, `ctrl+q`, is the XON flow-control character, with historical baggage.

---

## 🔎 review — third-party code review

<a name="review"></a>

After a development task is done, type the `/ask-review` command to summon **a different model** as a third party to "check + fix" the code just written: the review model has **full tool permissions**, and confirmed problems are edited in place — this is not a read-only audit. The review turn stays in the current session transcript, and after the review **the session keeps the review model** (it does not switch back automatically).

> **Command-triggered only**: only `/ask-review` starts a review. Typing `ask-review` as chat text does not trigger it (that is sent to the model as an ordinary message), which avoids accidental launches.

**The review prompt focuses on three checks** (each gets an explicit verdict):

1. **Is this round's requirement implemented** — is the requirement fully and correctly implemented, consistent with the requirement description
2. **Is anything missing** — feature points, edge cases, error handling, compatibility, tests, etc.
3. **Is anything wrong** — logic errors, potential bugs, type/compile errors, security and performance hazards, etc.

**Strict scope constraint** — the review is limited to **the changes made in the current round**, to avoid scope creep; only problems confirmed inside this round's changes are fixed directly, while pre-existing or unrelated issues outside that range are only recorded as notes and left untouched.

**Choosing the review model** (every `/ask-review` opens a picker):

- `/ask-review` → opens the **same selector as `/model`** (height-limited scrolling + fuzzy search): **the currently configured model is selected by default** (✓ marker), so pressing **Enter** starts the review with it
- **Pick another model** → written back to the config immediately (**both on disk and in memory**), and **that model becomes the default next time**
- **Cancel** (Esc) → no review is run, the config is unchanged
- The config is persisted in `<agent-dir>/pi-toolkits-review.json` (defaults to `~/.pi/agent/`):

```json
{ "model": "anthropic/claude-sonnet-4" }
```

- **Unconfigured / the configured model is no longer available** (e.g. it was deleted from pi's models.json) → a notice is shown and the list opens as usual (with no default entry in that case)
- Triggered while a task is still in progress (the agent is not idle) → you are told to wait and nothing runs; only one review may be active at a time
- Spec-review phase → refused (a spec under review must not be edited); ask mode is exited automatically because check + fix needs the full tool set
- A grey `review` status in the footer means a review model is configured

---

## 🧭 spec — write it, review it in the browser, then implement

<a name="spec"></a>

`/ask-spec [topic]` opens a spec-review phase: the agent explores the code, asks what it cannot infer, and writes a spec — no code changes while the spec is under review. Then it calls `spec_submit`, the review opens in **your browser**, and you annotate it **paragraph by paragraph**: every blank-line-separated block can carry notes, and every note comes back to the agent as its next message. The pre-rename `/ask-plan` alias was removed.

- **A brief that does not fit on a command line.** Run `/ask-spec` with no arguments and the phase is only *armed*: nothing starts, nothing changes, and the next message you send — multi-line, pasted, whole paragraphs with lists and code — becomes the brief the review starts from. Its first line also names the default file (`specs/<slug>.md`). Typing the bare command again, or `/ask-spec off`, cancels before anything starts.

- **Blocks are the unit of review.** Each paragraph is one block, with a badge telling you what changed since the previous round: `new`, `modified`, `moved`, `removed`. Unchanged blocks collapse, so a three-line edit does not look like a rewrite. Fenced code blocks stay whole.
- **Two levels of notes.** On a block, or global. Nothing finer — no text ranges to re-anchor after an edit.
- **Notes are pd.** Every note box is a promptdown editor: PD syntax is highlighted as you type, `Enter` continues a list item (`-`) and keeps the indentation, `Tab`/`Shift+Tab` indent at the caret, and `Esc` followed by `Tab` moves focus out. Height, border, padding, focus ring and the manual resize handle are unchanged.
- **The page keeps the review in view.** A two-column layout: the spec on the left; the revision stats and a clickable annotation index on the right. Global notes stay visible above the blocks even when the editor is closed.
- **Approve and deny both carry your notes.** They only choose the next step: approve means "start implementing" (with every note applied on the way), deny means "revise the spec and submit again".
- **History is kept.** Every submitted revision is stored under `<agent-dir>/ask-spec/<slug>/` and the header lets you reopen any of them read-only. Existing `<agent-dir>/ask-plan/` histories are migrated on first use.
- **A review that outlived its session.** If the terminal (or the network, or the machine) died mid-review, `/ask-spec --restore` finds this project's unfinished review, re-enters the phase, reopens the page and tells the agent to continue where it left off instead of rewriting the spec from scratch — the resume message even repeats the last feedback when the crash followed a denial, and quotes the stored snapshot when the spec file is gone. Several unfinished reviews open a picker; none means a notice and nothing runs. Approved reviews are finished and are not offered.
- **The review phase uses the boundary checks.** `/ask-perm` is switched on with its defaults when the review starts and restored when it ends; the only file the review phase may write is markdown.
- **Every revision gets a fresh window.** The review server closes shortly after you send a decision, so the next submitted revision starts a new server (the next free port in the shared 7600–7699 pool) and opens a new window instead of pointing you at a dead URL. That is a restart of the page, not of the review: every revision, annotation and decision is kept, and the history drawer still lists the earlier rounds.
- **Close without replying.** The top-right **Close** button asks for confirmation, stops this review's server and tries to close the tab without sending a decision or any message to the agent. If `/reload` has already removed the server, the page still enters a closed state instead of reconnecting forever.
- **Contents and back to top.** A column of warm grey bars sits at the reading column's right edge; pointing at it opens a table of contents (one bar per heading, current section marked) that jumps on click, and the whole column hides in the single-column layout. Once the right column has scrolled out of view, a "Back to top" button appears above the footer. Both are shared with `/ask-talk`.
- **Model switching is only ever what you asked for.** Nothing switches the session model behind your back — and you can now pick the model for a submission right in the footer. The model button sits left of **Send feedback** (on `/ask-talk`, left of **Continue**): it defaults to the model active when the page opened, shows the model id with a soft fade-out tail instead of a `...` ellipsis, and opens a picker above the footer. The top area (grouped by provider, fixed 340px height) lists available models **without the favorites** and scrolls on its own; the bottom **Favorites** area sits closest to the button, hides when empty, and shows up to 6 rows before scrolling on its own — so adding favorites never eats into the list above and never moves the favorites further from the mouse. The model list follows the session's model scope (`--models` / `enabledModels`) when one is set. Picking a row only changes the page's selection; pressing **Send feedback** / **Approve spec** / **Continue** switches the session model first, and if that switch fails the message is still sent on the current model with a warning in the terminal. Closing the page without submitting leaves the session model untouched. Favorites themselves are managed as usual with `ctrl+A` in `/model`.

**Browser on WSL**: the review server binds `0.0.0.0` and the URL is printed with the WSL address, because Windows cannot reach a loopback-only server inside WSL. The opener prefers a Windows-side launcher (`wslview`, `cmd.exe /c start`, `powershell Start-Process`) and only falls back to `xdg-open` elsewhere — that is the difference between "opens your browser" and "opens a browser inside WSL that you cannot see".

```text
/ask-spec build the export feature     # start the review from a one-line topic
/ask-spec                              # idle: arm it — your next message becomes the brief
/ask-spec                              # reviewing: leave the phase
/ask-spec off                          # leave the phase (the draft stays where it is)
/ask-spec open                         # re-open the review page
/ask-spec --restore                    # resume the unfinished review a lost session left behind
```

The spec lands in `specs/<slug>.md` — the same place `/ask-init` keeps specs, with the slug
coming from the topic or from the first line of an armed brief. Without an
agent framework the review still works, but `record_change` and `/ask-uat` stay unavailable
until `/ask-init`; the command says so when the review starts. Leave an open UAT page first:
the two phases do not run on top of each other.

---

## 💬 talk — annotate the last reply

<a name="talk"></a>

`/ask-talk` takes the agent's **last formal reply** — the final assistant message of the current turn, with thinking and tool calls excluded — and opens it in the same review page as `/ask-spec`: read it as a document, put a note on any paragraph, type a message at the bottom, press **Continue**.

No tool is registered, no tool set changes, no permission mode is touched and nothing is added to the system prompt: the command costs nothing until you type it, and it works inside `/ask` and the other phases.

- **Only the notes go back.** The message is `## Notes on your last reply` — each note with the block it quotes, clipped to 600 characters — followed by `## Operator's message`. The reply itself is not echoed: it is already in the model's context. If a compaction pushed it out, the reply is repeated once in full so the quotes still point at text the model can see.
- **One note per paragraph, no verdicts.** A conversation annotation is "here is what I think about this part", not a change request to triage; clicking the note edits it. Headings are navigation only — they appear in the contents but carry no notes.
- **No versions, no diff, no approval.** It is a snapshot, not a document under revision. Running `/ask-talk` again refreshes it: the same reply keeps your notes, a new reply starts empty.
- **Optional spec-mode handoff.** The **Spec mode** switch immediately left of the composer makes Continue enter `/ask-spec` and use the notes and message as the spec brief; off keeps the ordinary reply. The switch survives a page refresh and resets for a new reply. If spec mode cannot start, the notes are still sent and a warning explains why.
- **Pick a model for the reply.** The model button immediately left of **Continue** works the same way as on `/ask-spec` (provider-grouped non-favorites above a favorites block capped at 6 rows, trailing fade on long names): picking updates the button, and **Continue** switches the session to that model before sending — falling back to the current model with a warning if the switch fails.
- **Titled by session, and every run opens the window.** The page is named after the current session (its first prompt until the session gets a name), so pages from parallel sessions are told apart at a glance; each `/ask-talk` re-opens the window — same reply included — because the previous tab may be gone.
- **Download it as markdown.** The **Download** button writes the reply to `ask-talk-YYYY-MM-DD-HHmm.md`: a header with the session title, the model, the reply's timestamp and its size (characters, blocks, notes), then the reply itself with every note right under the block it annotates, then the composer draft if you typed one. Labels follow the page language; the reply is never translated. It also includes a note still open in its editor — the file is a snapshot of the screen, so that note reaches the file even if you never save it, and it keeps working after Continue or Close because the file is assembled in the browser.
- **Notes and the composer are pd.** Same editor as the spec page — highlighting, `Enter` list continuation, `Tab` indent, `Esc` then `Tab` to leave. The composer still starts at one line, grows while focused and collapses on blur, and `Cmd/Ctrl+Enter` still submits without inserting a newline.
- **Continue commits once.** It saves the notes and the composer text, sends one message and closes the port; the page then offers to be closed (a tab opened by an external launcher cannot be closed by script).
- **Or close without Continue.** The top-right **Close** button asks for confirmation and stops the review server without sending notes, the draft, or any message to the agent. It also works as a closed-state fallback when `/reload` has already made the server unreachable.
- **It refuses while the agent is running.** The host persists an assistant message at the end of a run, so annotating mid-run would silently show the *previous* reply.

```text
/ask-talk        # open (or refresh) the page for the last reply
/ask-talk off    # close it
```

---

## ✅ uat — acceptance ledger and browser page

<a name="uat"></a>

`/ask-uat` answers exactly one question: **what did I ship that I have not verified yet?**
It exists because agent-driven development produces more behaviour changes per week than
anyone can remember, and "I will test it later" is how acceptance debt turns into rework.

The unit of acceptance is a **behaviour**, not a commit. An implementation session writes one
change record per finished round plus a one-sentence, user-facing description of that behaviour
(`record_change`); the UAT side clusters many records into a few acceptance items — one
behaviour may need ten records, and one record may touch several behaviours.

**Requires the framework.** `/ask-uat` refuses unless the project has the framework state,
`AGENTS.md`, the memory contract and `.agents/implementations/`; run `/ask-init` first.
`record_change` is inactive in that state too. The check is feature-based, not byte-based:
your own edits to those files do not block the page.

```text
record_change (implementation)  →  /ask-uat (cluster)  →  browser (tick)  →  ledger
```

| Command | What it does |
| --- | --- |
| `/ask-uat` | cluster new change records into acceptance items, then open the page |
| `/ask-uat legacy` | same, but also cluster records that have no behaviour line (clustering those means reading them) |
| `/ask-uat open` | reopen the page without a model turn |
| `/ask-uat summary` | rewrite the shipped list from this round's items (works with the page closed) |
| `/ask-uat --clean` | retire every unchecked item and every unclustered record, and clear the shipped list (asks first; accepted items stay) |
| `/ask-uat --lang cn\|en` | set the page language; the choice is stored in the project ledger |
| `/ask-uat off` | stop the page server |

**Starting a new round is explicit.** `/ask-uat --clean` retires the acceptance debt instead
of hiding it: one `drop` event per unchecked (or reopened, or sent-back) item, one for the
records that were never clustered, and an empty shipped list. It asks for confirmation, keeps
accepted items, and opens the page on the cleaned queue. The events are append-only, so the
retirement stays visible in the ledger.

The page stays open across send-backs: **Close & exit** (top right) leaves `/ask-uat`
without sending anything.

**The page** opens with a progress head (`verified / rejected / total` plus how many records are
still unclustered), then lists open and sent-back items newest-first. Each item carries a 2-3
sentence summary and an expandable test plan (steps, edge cases, what not to test) with the
evidence records one click away in a drawer. Ticking an item appends a `check` event immediately;
**Send back** rejects it and opens a remediation note that grows as you type and is written
**once**, by an explicit action — `Send back` in the editor, `Hide note` (saves a draft without
sending), ticking the item, withdrawing the send-back, or `Close & exit`; typing itself saves
nothing, so the caret stays where it is — **it is a pd editor**, so PD syntax is highlighted,
`Enter` continues lists and `Tab` indents, while the 72→180px growth and the 2000-character limit
stay exactly as before. Closing the page cannot lose a decision.

**Send back** in the editor saves the note and delivers just that one item to the agent right
away as its own work order; the page stays open so you can keep verifying while the agent works.
If the main session is idle the message starts a turn, and if it is already running it is queued
as steering. The message tells the main agent to hand the fix to a background `subagent` (never
`async: false` and never `subagent_wait`), end its turn, and after the subagent wakes it record
the change and link it back to the rejected item; while `/ask-uat` is active, blocking waits and
foreground subagent launches are refused. Rejected items show a `Delivered` badge and
"delivered to agent" once sent, or a draft state with an inline **Send back** button when the
note was saved with `Hide note`. The footer shows whether the main session is working or idle
plus the sent-back/delivered counts instead of a batch button. **Close & exit** leaves without
sending anything; drafts stay in the ledger. Accepted items fold into a section you can expand
to undo a tick; a side rail shows the current batch, the queue commands, what was accepted last
and which records were retired.

**The page has two tabs.** *Checklist* is everything above. *Shipped this round* is a two-column
list of **module headlines** for the latest clustering batch: one row per module or area the
round touched, each a short headline (about 10 Chinese characters, never more than 12 — the
module plus what it roughly gained, fixed or changed this round) with a few concrete highlights
behind a click. Rows merge by module, not by screen, and the list length follows the change set,
never one row per record. Click a row to see its highlights; **Regenerate** rewrites the list
from the current items without touching the checklist. `/ask-uat summary` does the same from
the terminal, with the page closed.

**The page is bilingual.** The `中文 / EN` switch in the header (or `/ask-uat --lang cn|en`)
changes the copy, the dates and the language of the generated list. The choice is one `lang`
event in the project ledger, so it survives restarts and travels with the repo. Switching leaves
existing headlines and details alone; the next generation follows the new choice. Acceptance items keep the
project's own language — only the summary is written for the language you picked.

**The rules that keep it honest**:

- **Append-only ledger, immediate decisions.** `.agents/uat/ledger.jsonl` is an event stream
  (`candidate`, `batch`, `item`, `link`, `check`, `uncheck`, `reject`, `unreject`, `send`,
  `amend`, `merge`, `drop`, `features`, `lang`), committed to git, deduplicated by event id, and
  safe for two processes appending at once (no lock, no merge). Checking writes its event at
  once; `Send back` writes `reject` and `send` for that single item, and an edited note clears
  the delivered mark until it is sent again. A reject clears a tick and a tick clears a
  rejection.
- **Newer evidence reopens an item.** An item counts as accepted only against the evidence it was
  ticked with: attaching a record whose own timestamp is newer than the tick shows it as
  `reopened`. Attaching an older record (backfilling history) leaves it accepted.
- **Retiring is a first-class exit.** `uat_item op="drop"` takes an item id, a list of record ids,
  or both — the record-only form retires records without inventing an item for them. Records whose
  `record_change` hint starts with `none:` never enter the queue at all (the filter is derived, the
  ledger is not written). Both appear under "retired" on the page, so a shrinking queue never looks
  like lost work.
- **The queue has two lanes.** Records written by `record_change` carry a behaviour sentence and a
  normal `/ask-uat` run clusters them. Records that exist only as files (no behaviour line) stay
  pending but out of the run, because clustering them means reading every file — `/ask-uat legacy`
  includes them explicitly. One run clusters at most 12 items from 40 records either way.
- **The directory is the fallback index.** A change record written by hand still shows up as
  pending; `record_change` adds the behaviour sentence and the test hint, but it is not a gate.
- **The ledger belongs to the main checkout.** A session running in a linked git worktree writes
  its records and events to the main checkout, so acceptance history never splits.
- **Nothing else.** No editing, no ordering, no comments, no assignment. If clustering is wrong,
  ask the agent in chat — it has `uat_item` (link / amend / merge / drop) while the page is open.

**Change-record format** (what `record_change` writes):

```text
.agents/implementations/YYYY-MM-DD_HHMM_<slug>.md
# YYYY-MM-DDTHH:MM±HH:MM — title
```

Older records (`YYYY-MM-DD_<slug>.md`, second-precision headers) keep working: the reader is
lenient, only the writer is strict. The audit reports new non-canonical records as `W-REC-01`.

---

## 🗜️ compact — dedicated compaction model

<a name="compact"></a>

pi's `/compact` and auto-compact summarize the context **with the current session model** by default — the main model is usually expensive and slow, while compaction summarization is a textbook "a cheap fast model does this well" job. This feature configures a dedicated model to take over summarization for **all three compaction triggers**:

| Trigger | After takeover |
| --- | --- |
| Manual `/compact [instructions]` | summarized by the compaction model, custom focus is injected as usual |
| auto-compact threshold reached | summarized by the compaction model |
| context overflow recovery | summarized by the compaction model, retry behavior unchanged |

**Parts that are identical to pi's built-in behavior after takeover** (the built-in implementation is mirrored verbatim — copied from 0.87.1; apart from the two 1.4.0 fixes adopted here, `compaction.js` only changed once since, in 1.7.0, and that was the host-side token estimate; the mirrored usage accounting also follows the 1.5.0 `cost.totalFromProvider` and 1.7.0 `imageOutput` merge rules — and only the executing model changes; the conversation serializer itself is imported from the host, so it follows whatever the running host does, e.g. 1.2.0 stops feeding assistant thinking back into the summarization request):

- **Summary format** — the structured Goal / Progress / Key Decisions checkpoint; when a summary already exists, the iterative-update prompt is used so information carries over instead of being lost
- **Split behavior** — the `keepRecentTokens` retention policy, and `firstKeptEntryId` / `tokensBefore` passed back unchanged
- **Output budget** — summaries ask for the model's own output limit, exactly like the built-in since 1.4.0 (#9512: a fixed 0.8×/0.5× `reserveTokens` cap made long reasoning fail the summary with "generation hit the token cap"); `reserveTokens` only decides when compaction starts
- **File-list tail** — `<read-files>` / `<modified-files>` tags are appended to the summary as usual, with details maintained in the same shape
- **Usage accounting** — the compaction model's tokens/cost are counted in the session statistics
- **Cancellable** — `Esc` during compaction cancels cleanly (the signal is passed through to the underlying call)

**Configuration** (`<agent-dir>/pi-toolkits-compact.json`, defaults to `~/.pi/agent/`):

```json
{ "model": "google/gemini-2.5-flash" }
```

- `/compact-model` — view/replace: the **same selector as `/model`** (height-limited scrolling + fuzzy search), with **the currently configured model selected by default**; Enter confirms, picking another model writes it, cancelling leaves it unchanged (to clear the config: edit `pi-toolkits-compact.json` and set `model` to `null`)
- Unconfigured = feature disabled, everything goes through pi's default at zero overhead; a grey `compact` status in the footer means it is configured

**Lossless fallback** (this feature can never "break" compaction):

| Situation | Behavior |
| --- | --- |
| Not configured | falls straight back to pi's default compaction |
| Configured model unavailable (e.g. deleted from models.json) | warning + fallback |
| Summarization failed / empty summary / token limit hit | notice + fallback to pi's default compaction |
| User cancelled (`Esc`) | clean cancel, no error spam |

> **Implementation notes**: the takeover point is the official `session_before_compact` extension event (all three triggers pass through it); returning a compaction result takes over completely, returning `undefined` falls back to the built-in. The auto-compact path never shows any dialog (the handler only calls `notify`). `/tree` branch summarization (`session_before_tree`) is a different event and is not taken over in this iteration — it is left for later.

---

## 🚀 autostart — session startup automation

<a name="autostart"></a>

A first step for multi-repo projects: declare inside the project which slash commands should run automatically "when a new session starts" — the first use case being `/add-dir` mounting sibling repositories, so a new session does not have to replay them by hand.

**Configuration** (`<project root>/.pi/autostart.toml`, committed with the project; `.pi/` is pi's project-level config convention, following `.pi/mcp.json`):

```toml
version = 1

[command]
run = [
  "/add-dir ../shop-frontend",
  "/add-dir ../shop-api",
]
```

No file = feature disabled, zero overhead, silently skipped.

**Two sources, executed in order, never merged**:

| Source | Path | Trust gate |
| --- | --- | --- |
| global (operator defaults) | `<agent-dir>/autostart.toml` (default `~/.pi/agent/autostart.toml`) | none — the file belongs to the operator |
| project | `<project root>/.pi/autostart.toml` | requires project trust |

The global list runs first, so a project can override an earlier setting (for example a later `/ask-perm` with different arguments). Use the global file only when you want the same commands in every project; per-project files remain the recommended default.

An **identical command line** declared by both sources runs once: a duplicate is skipped for that replay, so a global `/ask-perm ...` copied into a project does not run (or announce itself) twice. Different commands still both run, which is what keeps a project override working.

**When it runs**:

| session_start reason | Replayed | Why |
| --- | --- | --- |
| `startup` / `new`, empty session | ✅ | a new session, replay as declared |
| `startup` on a session that already has history | ❌ | that is a process started on an existing session (`pi -c` / `-r` / `--session` / `--fork`), and its branch already carries the state a replay would rebuild |
| `fork` (in-process) | ✅ | the branch point may predate the config's appearance |
| `resume` (in-process `/resume`) | ❌ | the restored branch already carries the mount state from its time, replaying would conflict |
| `reload` | ❌ | extensions are rebuilt, replaying would duplicate side effects |

> The `startup` split is not cosmetic: pi reports `startup` for **every** process start, including one that opens an existing session. `resume` is emitted only for in-process session switches, never for `pi -c`. Lines 1–2 of the table are therefore decided by the session's content (does it already hold a message?), not by the reason alone.

**Safety gates** (in order):

1. **project trust** — no command runs automatically in an untrusted directory (a warning is shown); a config parse failure likewise prevents execution (an error is shown)
2. **Command pre-validation** — only commands **registered by extensions** are executed; an unregistered command name is **skipped with a warning** and never sent to the model (for an unhandled `/x`, `sendUserMessage` treats the text as an ordinary message and sends it to the LLM — this is exactly why pre-validation is mandatory)

**Key constraint: extension commands only**. Commands registered via `registerCommand` such as `/add-dir` (pi-add-dir) and `/cd` (pi-cd) work; built-in commands (`/compact`, `/reload`, `/resume`, …) are dispatched in the TUI layer and cannot be triggered from the extension layer; skill commands (`/skill:name`) are an expansion mechanism rather than an execution mechanism. The target extension you depend on (e.g. pi-add-dir) must be installed first.

> **Implementation notes**: execution uses `sendUserMessage(cmd, { expandPromptTemplates: true })` — that option routes `/cmd args` into command dispatch instead of the model prompt path (the wrapper defaults to `false`; `_tryExecuteExtensionCommand` is byte-identical across 1.2.0–1.6.1, and although 1.5.1 moved the rest of `sendUserMessage` into `_preparePrompt`, the extension-command branch is still its first early exit — see the host-compatibility discipline in AGENTS.md). Pre-validation uses `pi.getCommands()` (accepting only `source: "extension"`). Depends on `smol-toml` (zero-dependency, ~10KB, TOML 1.0).

---

## 🧠 init — agent memory framework

<a name="init"></a>

`/ask-init` installs one opinionated memory shape into a project, or adopts the
documentation that is already there. The point is not the directory names — it is
the split between three things that decay when mixed:

| Family | Location | Answers | Lifetime |
| --- | --- | --- | --- |
| **spec** | `specs/` (roadmap `PLAN.md` + `<unit>.md`) | what to do, how it will be accepted | written before work, status updated at close |
| **memory** | `.agents/memory/` | what is known, decided, and why | long-lived; append and compact only |
| **evidence** | `.agents/implementations/` | what changed, when, with what proof | one record per change, never rewritten |

Only agent-facing material moves under the hidden `.agents/` directory, so the
repository root stays readable: `AGENTS.md`, `specs/`, `design/`, `docs/`,
`legal/` remain visible and reviewable.

**Commands**:

| Command | What it does |
| --- | --- |
| `/ask-init` | first run: detect → plan → confirm → move/scaffold/snapshot → dispatch; installed framework: refresh framework-owned text, then audit (no model turn) |
| `/ask-init plan [--deep]` | print the plan and write nothing (`--dry-run` is the same), including the framework-parity section |
| `/ask-init check` | audit the installed framework, including framework-vs-template parity (read-only; writes only a runtime report under `.agents/framework/reports/`) |
| `/ask-init roots` | sync the directories added with `pi-add-dir` into the framework state |
| `/ask-init refresh [--adopt]` | the refresh step on its own (also run by `/ask-init`): framework-owned files + the `AGENTS.md` workflow block; hand-edited files are left untouched. `--adopt` takes ownership of a legacy file that has no anchor, after you reviewed it |
| `/ask-init --yes` | skip the confirmation panel |
| `/ask-init --lang zh\|en` | rendering language for framework-generated files (per run; default: detected from the project's own docs) |

**Re-running is safe.** On an installed framework `/ask-init` first compares the
project's framework text with the version you are running: missing or behind
framework-owned files are refreshed, hand-edited files are left untouched, and
then the audit runs. If nothing drifted it says so and leaves framework files unchanged — no model
turn; the audit still writes its runtime report. After a package upgrade run `/ask-init` (or `/ask-init refresh`) and
`/reload` when the workflow block changed.

**What “installed” means for the ask loop**: `.agents/framework/state.toml`,
`AGENTS.md`, `.agents/memory/README.md` and `.agents/implementations/` exist. The
content is yours — small edits do not stop `/ask-uat` or `record_change`. Commands
that need the framework refuse with the missing list instead of guessing.
Mutating runs (including `refresh` and `roots`) refuse while `/ask`, a spec review
or the UAT page is active; `check` and `plan` stay available.

A project written by an older tool has no template anchor. `/ask-init` reports those
files as `I-FW-01` and leaves them alone because it cannot tell an old template from
your edit. Review one, then run `/ask-init refresh --adopt` to take ownership of the
current bytes; the next refresh updates them normally.

**What the mechanical half guarantees**:

1. **Snapshot first** — every path the run may write (including every file whose
   path references are rewritten) is copied to `.agents/framework/snapshots/<stamp>/`
   with a sha256 manifest and the `git status` of that moment.
2. **Writes stay inside the repository** — added roots are never written from
   extension code; a scope card there is an ordinary tool call and therefore goes
   through the permission gate.
3. **Nothing is clobbered** — a create skips an existing path; a move refuses a
   non-empty destination and turns the conflict into a manual task.
4. **Counts reconcile** — the reference rewrite uses the same bare-reference
   predicate as the survey, so "N occurrences in M files" from the plan is what
   the run reports (and the rewrite report lists every file).
5. **No silent loss** — a coverage table (`.agents/framework/reports/coverage-*.md`)
   gets one row per migrated source section: found, declared with a destination, or
   open with a reason. The audit fails while any row is open.

The prose half is a bounded work order with acceptance criteria per task: fill the
entry, merge the legacy plan, triage `todos/` into specs, deduplicate sections,
record budget debt, fill the coverage table. The model closes its own loop with the
`framework_audit` tool (activated for the run only).

**Migration of an existing project** moves `memory/`, `implementations/`,
`prompts/` under `.agents/` (one `git mv` each), moves `memory/PLAN.md` to
`specs/PLAN.md` byte-identically, and rewrites path references — with the counts
reported before and after. `todos/` is retired: requirement wording goes into the
unit spec verbatim. The default pass is conservative: install, fix mechanical
drift (tombstones, duplicated sections, appendix order), and record an over-budget
`AGENTS.md` as debt instead of rewriting prose; `--deep` opts into structural edits.

**Audit codes** (stable, so reports compare across runs):

- **paths** — `E-PATH-01` bare legacy paths while a legacy directory still exists (a move would break them); `W-PATH-01` the same references once the legacy directories are gone.
- **structure and state** — `E-STATE-01` memory gitignored, `W-STATE-01` memory not yet committed, `E-STATE-02` state version mismatch, `E-INDEX-01` index ↔ file mismatch, `E-LINK-01` broken internal links, `E-CONTRACT-01` missing memory contract.
- **memory hygiene** — `W-BUDGET-01/02` `AGENTS.md` / memory file over budget, `W-DUP-01` the same section in two files, `W-ORDER-01` sections appended after the appendix, `W-COV-01` open coverage rows, `W-META-01` `FUTURE.md` entry without a trigger, `W-EVID-01` `FINISHED.md` entry without evidence, `W-PLAN-01` spec/spec-plan drift, `W-OVERRIDE-01` `AGENTS.override.md` shadowing the entry, `W-SCAFFOLD-01` unfilled `TODO(ask-init)` markers.
- **roots and retired dirs** — `W-ROOT-01` agent-only directory at the root, `W-ROOT-02` zero-byte root file, `W-ROOT-03` missing registered root, `W-ROOT-04` scope card too large, `W-TODO-01` retired `todos/` still present.
- **framework files** — `W-FW-01` managed file edited by hand, `W-FW-02` managed file missing or behind the installed template, `W-FW-03` workflow block missing/behind/malformed or hand-written without markers, `W-FW-04` required framework file missing, `I-FW-01` no template anchor (cannot tell a hand edit from older bytes; review and `refresh --adopt` if it is the framework’s own text).
- **acceptance** — `E-UAT-01` unparseable ledger line, `W-UAT-01` item points at a missing record, `W-UAT-02` candidate waiting too long, `W-UAT-03` item open too long, `W-REC-01` non-canonical change record, `I-UAT-01` acceptance ledger not installed.
- **info** — `I-AGENTS-01` `.agents/skills` present, `I-INSTALL-01` framework not installed yet.

**Multi-repository workspaces**: memory lives in the main repository only.
`pi-add-dir` injects each added root's `AGENTS.md` verbatim into every request, so a
root entry must stay a **scope card** (≤30 lines: what lives there, its commands,
which main-repo memory file describes it) — never a second copy of the rules.

The framework contract shipped into a project is English (it is read by models and
published); framework-generated files are rendered in that project's language. The
package never directs the model which language to write or reply in.

> **After the run**, `/reload` so the new `AGENTS.md` enters the prompt. The
> framework version lives in `.agents/framework/state.toml`; a project whose state
> version is newer than the installed tool is never migrated.

## 🧷 keep — session backlog for parallel work

<a name="keep"></a>

**What this does.** `/keep-quit` marks the current session unfinished and quits in one step, so the
list of open tasks is written down at the moment you walk away instead of reconstructed from memory
a day later. `/keep-load` lists exactly that backlog. Loading does **not** remove anything:
`/keep-drop` (or `ctrl+r` in the list) is the only way out.

Kept and loaded are two axes on purpose. A session is *kept* while it is unfinished and *loaded*
while some pi process has it open, and the second one is a record, not a lock: a hard-killed
process leaves a stale marker, so a loaded row stays selectable and can be loaded again. The next
read after that process is gone notices the dead pid and marks the session unloaded again.

State is an append-only ledger at `<agent-dir>/pi-toolkits-keep/keep.jsonl` with four events
(`keep`, `drop`, `load`, `unload`); everything the list shows is a pure fold over it, so two pi
processes can append at the same time without a lock. Nothing here calls the host's session
listing (576 ms for this project's 109 sessions, 9.8 s for the whole agent dir) — the backlog reads
only the ledger, and `rebuild` reads 16 KB per session file when you have to restore it.

| command | what it does |
| --- | --- |
| `/keep-quit [note]` | mark this session unfinished and quit; the note falls back to the session name, then to the first user message |
| `/keep-load` | open the backlog: `↑↓` move, enter load, `ctrl+r` drop, esc cancel; already-loaded rows are dimmed but still selectable |
| `/keep-load <n\|id>` | load by 1-based index or session id prefix |
| `/keep-load --all` | include other projects, with a project column |
| `/keep-load rebuild` | re-add keeps from the breadcrumb each session file carries (recovery after the ledger is lost) |
| `/keep-drop` | remove the current session from the backlog |

The next interactive start shows the backlog as one line — `2 not loaded · /keep-load`. Loading a
session injects the note you left at quit time as a message the model can see without triggering a
turn, so it knows where you stopped. The current session never lists itself: `/keep-quit` and
`/keep-drop` are its commands.

**Not a lock.** Two processes can still open the same session file; this records that they did, it
does not prevent it. `pi -ne` and headless runs never write `load`, so they stay invisible here.

## 🆕 whats-new — release notes after an upgrade

<a name="whats-new"></a>

**What this does.** The first interactive `pi` start after an upgrade prints the notes for every
version between the one you last ran and the one you just installed — once. Later starts are
silent: the version is recorded in `<agent-dir>/pi-toolkits-whats-new.json`, so the notice never
comes back for that version. A fresh install is silent too (there is no previous version to
report from), and a downgrade is not an upgrade.

The notes are the bundled `CHANGELOG.md`: `pnpm release` renames its `## Unreleased` section to
the version being published (`--skip-changelog` bypasses that gate), so the notes always describe
the version that actually shipped. The startup notice is a session entry — it survives theme
changes and invalidations, and it stays out of the model context, so it costs no tokens. It is
capped at four versions and six notes per version; the file keeps everything. There is no slash
command: this is a plugin, and an automatic notice should not occupy the host's command namespace.

**Boundaries** — interactive TUI only: print/JSON/RPC sessions have no transcript to append to,
so they leave the notice for the first interactive start instead of consuming it. Notes appear
only when the version *increases*; reinstalling or downgrading records nothing new. If
`CHANGELOG.md` has no section for the running version, the notice still reports the version
change with an explicit "no release notes bundled" line rather than inventing content.

---

## 🛠️ Development

<a name="development"></a>

**pnpm is the only supported toolchain** — never use `npm install` / `npm publish` in this repo.

```bash
pnpm install      # install deps
pnpm typecheck    # tsc --noEmit
pnpm test         # vitest (all feature unit tests)

pnpm check:keybindings   # audit this plugin's keys against the host's own dispatch table
pnpm check:compat        # re-measure the declared pi range against real hosts (fails if it drifted)
pnpm approval-report     # summarize the local approval log (answer mix, targets, rule candidates)
```

### Project structure

```text
src/
├── index.ts              # entry point: aggregates feature modules
├── lib/                  # shared infrastructure (tool-set snapshot/restore,
│                         # gate bus composing tool_call policies, jailed-tool
│                         # registry the boundary gate consults,
│                         # rolling JSONL approval log,
│                         # model-key resolution shared by review & compact)
└── features/             # feature modules — one directory per feature
    ├── ask/              # ask mode: command + state machine, bash sandbox,
    │                     #           scratch notes (temp dir + scratchpad tool),
    │                     #           system prompt banner, tests
    ├── autostart/        # session startup automation: autostart.toml parsing,
    │                     #           command pre-validation + replay, tests
    ├── compact/          # dedicated compaction model: session_before_compact
    │                     #           takeover + /compact-model, store, prompts,
    │                     #           tests
    ├── favorites/        # model favorites: selector + cycle patches,
    │                     #           persisted store, tests
    ├── init/             # agent memory framework: detect/plan/apply/audit,
    │                     #           template parity + refresh, workflow markers,
    │                     #           templates, tests
    ├── permission/       # session-scoped boundary permission: modes, panel,
    │                     #           bash units, policy, session grants, prompt,
    │                     #           audit payload, tests
    ├── spec/             # browser-reviewed specs: phases, block diff,
    │                     #           review server, UI, tests
    ├── review/           # third-party review: command trigger,
    │                     #           review model config store, prompt, tests
    ├── stash/            # prompt stash: hotkey state machine + tests
    ├── uat/              # acceptance ledger: records/ledger, page server,
    │                     #           record_change + uat_item, UI, tests
    └── whats-new/        # release notes after an upgrade: CHANGELOG parser,
                          #           last-seen store, startup notice, tests
```

**Adding a feature**: create `src/features/<name>/` exporting `registerXxx(pi)` and call it from `src/index.ts`. Existing modules stay untouched. Each feature ships its own `*.test.ts` (vitest) — keep them deterministic (inject clocks/state, no real agent-dir writes).

**Publishing** (one command; CI performs the upload):

```bash
pnpm release patch   # 0.1.2 → 0.1.3
pnpm release minor   # 0.1.2 → 0.2.0   (patch zeroed)
pnpm release major   # 0.1.2 → 1.0.0   (minor + patch zeroed)
pnpm release patch --dry-run        # preview without changing anything
pnpm release patch --prepare-only   # stop at the local tag, print the push command
pnpm release:github                 # create/verify the GitHub Release for the current version
pnpm release:github --audit         # list npm versions vs GitHub Releases vs remote tags
```

Releasing is a **tag push**. `pnpm release` runs the gates (`typecheck`, `test`, UI checks), promotes the `## Unreleased` section of `CHANGELOG.md` to the new version (an empty section aborts the release — `--skip-changelog` opts out), bumps the version, commits, tags `vX.Y.Z`, pushes the branch and the tag — then waits for the GitHub Actions `publish` workflow. That workflow publishes with **npm trusted publishing (OIDC)**: no npm token, no interactive 2FA, and a provenance attestation on every version. **A green workflow run is the release's success criterion** — the script does not poll npm afterwards; the package page is the place to check propagation and provenance.

`--prepare-only` is the "prepare everything, decide later" switch: it stops after commit+tag and prints the exact push command. `--no-wait` returns right after the push; `--local` is the emergency path that publishes from this machine with the old token. A failed workflow is retried on the same tag (`gh workflow run publish.yml -f tag=vX.Y.Z`); an already-published version is skipped, so the rerun is idempotent.

One-time setup by the maintainer (interactive 2FA): `npm trust github @andares/pi-toolkits --repo andares/pi-toolkits --file publish.yml --env npm --allow-publish`. The GitHub Release remains best-effort (`GITHUB_TOKEN`); `pnpm release:github` backfills it without touching npm.

---

## 🤝 Contributing

<a name="contributing"></a>

PRs and issues welcome. A few conventions:

- **pnpm only** — never `npm install` / `npm publish`; use `pnpm add` / `pnpm publish`
- **Feature-module pattern** — one directory per feature (`src/features/<name>/`), export `registerXxx(pi)`, register in `src/index.ts`; shared infra goes in `src/lib/`
- **Tests** — every feature ships vitest cases; keep them deterministic (injectable clocks/state), no writes to the real agent dir
- **Built-in patches** (favorites) must stay **version-guarded and idempotent** — verify the target prototype members exist before patching, guard against double-apply, degrade with a `console.warn` instead of breaking the extension
- **Built-in prompt sync** (compact) — the summarization prompts in `src/features/compact/prompt.ts` are copied verbatim from pi's built-in compaction; when upgrading the pi dependency, diff `dist/core/compaction/compaction.js` (and `utils.js`) and update the strings + assembly helpers to match, keeping takeover output byte-compatible with stock
- **Keybindings** — before picking a new shortcut, check pi defaults + reserved keys, terminal control chars, and OS/terminal-emulator grabs; prefer `ctrl+alt+<letter>` for cross-platform safety. Do not stop at "it works on my machine in the main screen": in `fullscreen` mode (pi's default since 1.0) the alt-screen layer consumes `tui.altScreen.*` **before** dialogs see the key, and on Windows/WSL several of those bindings differ from the Linux defaults. Run `pnpm check:keybindings [candidate...]` (and `pnpm check:keybindings --all` after a pi upgrade) — it probes the installed host's resolved keybinding table with the host's own `matchesKey`. A key free in the host table can still be taken at the machine layer: Windows Terminal binds `ctrl+v` (paste) and `ctrl+shift+f` (find), and third-party Windows tools commonly grab `ctrl+alt+<letter>` (a screenshot tool once took `ctrl+alt+f`) — so try the key for real on the target machine before shipping it.
- **Host compatibility** — the peer range is a measured statement, not a wish: `pi >= <floor>` with no upper bound, where the floor is the oldest release that still passes the full gate and every published version from the floor up to the newest verified one has been tested. Move the host dependency only together with a green `pnpm check:compat` run — it re-measures the declared range against real hosts and fails if the declared floor drifts from the measured one. See the pi 宿主兼容 section of AGENTS.md; keybinding collisions found during an upgrade are reported to the maintainer for a decision, never re-keyed silently.
- **Quality gate** — `pnpm typecheck && pnpm test` must pass before submitting

---

## 📄 License

<a name="license"></a>

MIT © 2026 Andares Cui. See [LICENSE](LICENSE).
