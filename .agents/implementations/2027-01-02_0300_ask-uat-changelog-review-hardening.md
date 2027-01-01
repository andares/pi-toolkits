# 2027-01-02T03:00+08:00 — Harden ask-uat changelog writes after third-party review

Third-party review of `specs/关于-ask-uat.md` found and fixed two confirmed defects in the new Changelog implementation:

- Markdown section discovery now skips fenced code blocks in `src/features/uat/changelog.ts`. Previously, an example `## 1.2.3` inside a fence appeared in the version selector and could receive appended entries. `parseChangelogMarkdown`, `appendUnreleased`, and `appendToVersion` now share the same fence-aware heading scanner.
- Changelog file reads now resolve both the project root and the target file and refuse paths that escape the project. Previously, a `CHANGELOG.md` or `CHANGELOG.dev.md` symlink could disclose and overwrite a file outside the repository, bypassing the intended two-file write boundary.

Regression coverage added:
- `changelog.test.ts`: fenced example headings are ignored for parsing and writes; outside-project symlinks are neither read nor modified.
- `server.test.ts`: a real read-only target returns HTTP 500 `write-failed`, leaves the file unchanged, and appends no `changelog-write` event.
- `ui/tests/uat-changelog.spec.ts`: verifies the page language switch localizes the Changelog chrome while draft entries stay fixed bilingual; `mock-server.mjs` now models `/api/lang` and resets page language.

Verification: `pnpm typecheck` and `pnpm test` green (73 files / 1312 tests); `pnpm ui:typecheck` and `pnpm ui:test:browser` green (42 tests); `git diff --check` clean. LSP diagnostics on the changed files show no errors, only pre-existing/style hints. AGENTS.md's verification block was updated with the final counts and review fixes.
