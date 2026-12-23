# 2026-12-23T16:07+08:00 — Correct pi 1.11.0 compatibility review findings

Third-party review corrections for the pi 1.11.0 compatibility migration.

- `CHANGELOG.md`: replaced the inaccurate claim that “nothing in this package changed” and the incomplete “1.11.0 only …” summary with the precise public result: every published host from 1.2.0 through 1.11.0 was verified, no runtime code changes were needed, and the minimum host is now 1.2.0.
- `src/features/favorites/patch-cycle.ts`: clarified that `cycleModel` is byte-identical across the supported range; the 1.5.1 index-math refactor belongs to `_cycleScopedModel` / `_cycleAvailableModel`, which this patch replaces. The previous parenthetical incorrectly made those refactored helpers sound byte-identical.
- `AGENTS.md`: recorded that the required real-machine keypress check was not performed; the automated keybinding-table audit is not a substitute for that check.

Review validation: `pnpm typecheck`, `pnpm test` (70 files / 1229 tests), `pnpm ui:typecheck`, `pnpm check:keybindings ctrl+a ctrl+j ctrl+alt+y ctrl+r`, `pnpm check:compat --skip-tests` (window 1.8.0–1.11.0, probes through 1.2.0, declared/measured floor >=1.2.0), and real pi 1.11.0 smoke all passed. `git diff --check` is clean.
