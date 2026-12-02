# 2026-12-02T15:35+08:00 — Permission parser: approval-log round 2 (44 → 25 would-ask)

Replayed every `ask` recorded in `~/.pi/agent/approval-log/audit-000001.jsonl` between 2026-11-13 and 2026-12-02 (912 records, 107 asks, 47 of them in the window) through the current `parseCommandUnits` + `decideProgram` with the record's modes/roots and an empty grant table. Baseline: **44 of 47 would still ask**. After this round: **25**, and every one of them is an intentional fail-closed ask.

**Fixed (all in `units.ts`)**

1. `curl` operands are URLs, not paths. `curl "${H[@]}" "$API/x"` — an unresolved array/variable operand — is no longer "unresolved path argument" (17 asks; the log's largest class). The file side of curl is declared separately in `WRITE_VALUE_OPTS` (`-o`, `--output`, `--output-dir`, `-D`, `--dump-header`, `-c`, `--cookie-jar`).
2. That new write-flag pass is fail-closed: an unresolved `-o`/`--output` value used to be dropped silently, so the write was judged against the working directory. Now it is an opaque `unresolved output target`. The same applies to the generic `-o`/`--output` handling.
3. `-o` is an output file only for the commands that define it that way. `find … -o -name x` and `grep -o PATTERN` were writes to an "output file" named after the next word (greps' pattern even resolved through the glob fallback to the base directory). `DASH_O_IS_FLAG` covers find/fd/grep-family/ps/mount/umount/ssh-family/rsync/tar; `docker compose config --output f` still counts as a write (test).
4. Shell keywords and grouping words are structure: `if`/`then`/`else`/`elif`/`fi`/`while`/`until`/`!`/`{`/`}` are stripped at segment edges (trailing `}` and `]]` too), and `[[` joined `READ_COMMANDS`. A read-only `for … do if [ -d "$d/x" ]; then echo "$d"; fi; done` no longer parses as a write named `if`.
5. A glob resolves to its **literal prefix** instead of the directory that contains the prefix: `rm -f /tmp/snap*.txt` → `/tmp/snap`, so it stops hitting `rm`'s destructive table as "deleting a temp root" (2 asks). `rm -rf /tmp/*` and `rm -rf *` still resolve to the root itself and still ask.
6. Literal assignments are substituted across segments, but only inside a plain sequential command: `PI=/opt/pi; grep … "$PI/docs"` (6 asks, the `PI=<install path>` idiom). `canPersistAssignments` refuses the whole command when it contains `(`/`)`/`&`, a conditional (`if/then/else/fi/case/esac/while/until/for/do/done`), a function, or a builtin that can reassign behind the parser's back (`read/eval/source/export/unset/declare/local/set/…`); `isUnconditional` refuses an assignment behind `&&`/`||` or inside a pipeline; a non-literal value forgets the variable instead of substituting it. Tests cover `false && d=/safe`, `if … then d=/safe; fi`, `d=$(mktemp)`, `read d`.
7. A copy reads its sources and writes one destination (`cp`, `ln`, `install`, `rsync`, `scp`, `-t DIR` included); `mv` stays a write on both ends. `ln -sfn <outside>/node_modules /tmp/x/node_modules` no longer asks about writing the source.
8. `scp`/`sftp`/`rsync` value flags (`-P`, `-o`, `-i`, …) are data, and `host:path` / `user@host:path` is a remote path, not a local target: `scp -P 2158 -o BatchMode=yes /tmp/a.php host:/tmp/a.php` is one read, not four writes.

### Still asking (25, deliberate)

5 mysql heredocs (real write SQL), 4 calls to shell functions defined in the same command, 3 `node -e`/`node -p` outside the project, 2 `docker exec`, 2 `sudo` to `/etc/hosts`, 3 commands whose quoting is broken bash, `python3 -c "$F"`, `php -l "$F"` inside docker, `playwright-cli run-code "$TOKEN"`, `cp` into a `$(seq)`-driven loop variable, process substitution.

**Evidence**

- `pnpm typecheck` green; `pnpm test` **61 files / 1070 tests** (permission 153, including 6 new cases in `approval-log regressions (2026-11 → 12)`).
- Replay harness run inside the repo with the temporary file removed afterwards; the replay output and the remaining-ask breakdown are in `AGENTS.md` → Feature: permission → 日志驱动优化（2026-12-02，第二轮）.
- Real pi 1.7.0 smoke: `pi -p --no-extensions -e ./src/index.ts --tools '' 'Reply with exactly: OK'` → `OK`.
- `pnpm check:compat` not re-run: only `units.ts` changed, no host API is touched.
- README / README.zh-CN: "What is inspected" rewritten for the new rules and the read-side blind spots; CHANGELOG `## Unreleased` gained the two permission bullets.
