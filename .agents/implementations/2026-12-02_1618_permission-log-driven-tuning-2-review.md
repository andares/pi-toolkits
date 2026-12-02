# 2026-12-02T16:18+08:00 — Permission review: close curl, copy, and assignment edge cases

Third-party review of the permission log-driven tuning round, limited to `src/features/permission/` and its documentation. The original 47-ask replay still produces 25 intentional asks after these fixes.

**Confirmed and fixed**

- `rsync --remove-source-files` was classified as reading its outside source even though rsync deletes it. The source is a write again; `policy.test.ts` asserts that a normal rsync to temp is allowed while the removing form asks.
- Curl's new URL exemption could swallow local-file options, and its new output table only accepted separated values. Added `--opt=value` / `-ovalue` handling, explicit local-file options (`--cacert`, `--config`, `--upload-file`, certificates, sockets, etc.), output files (`--trace`, `--trace-ascii`, `--stderr`, `--etag-save`, `--libcurl`), and kept option-shaped unresolved words out of the URL exemption. `--output-dir -` correctly means a literal directory, not stdout.
- Literal-assignment substitution survived `printf -v NAME …` and arithmetic expansion, both of which can change the variable after the parser recorded it. Those commands now disable substitution, so a stale `/tmp` judgement cannot be applied to a later `/etc` write.
- Copy source/destination handling treated every `install` operand except the last as a source and only recognized separated `-t DIR`. `install -d` now marks every operand as a write, and `-tDIR` / `--target-directory=DIR` resolve the actual destination.

**Not fixed (pre-existing / out of scope)**

- Curl data/form payloads can themselves read files (`-d @file`, `--data-binary @file`, `-F name=@file`). Those options were already declared data and their file reads remain a read-side blind spot. A follow-up should parse the `@file`/`@<file>` forms explicitly, preserving stdin and literal-`@` cases.

**Evidence**

- `pnpm typecheck` green; `pnpm test` **61 files / 1073 tests** green; permission **157** tests.
- Original replay window (2026-11-12 → 2026-12-02T07:00:52.951Z): **47 logged asks, 25 would still ask**, unchanged after the review fixes.
- LSP probe on the three changed permission files: no type errors; only pre-existing style-rule warnings.
- README / README.zh-CN and AGENTS.md updated with the rsync/install exceptions and review evidence.
