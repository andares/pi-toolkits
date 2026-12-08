# 2026-12-08T18:47+08:00 — 浏览器三页多行输入换成 pdeditor（无视觉 Solid bridge）

`ui/src/PdTextarea.tsx` is the only new component: a no-visual Solid bridge over `<pd-editor>` (from `@andares/pdeditor/element`). It registers the element at module scope, forwards controlled value / placeholder / disabled / maxLength / styles / spellcheck, bridges `pd-input` / focus / keydown, and hands the host an imperative handle (`value()`, `measure()`, `refreshLayout()`, `focus()`).

Four surfaces were rewired onto it, with their own height policies untouched:

- `ui/src/SpecView.tsx` — `NoteEditor` (global and per-block notes share it).
- `ui/src/TalkPage.tsx` — block note editor and the footer `Composer` (via `shared.tsx`).
- `ui/src/shared.tsx` — `Composer` keeps its 1-line ↔ `min(40vh,220px)` policy and its "collapse only after pointerup" rule; `composerMetrics` was replaced by `measure()`.
- `ui/uat/App.tsx` — send-back note; `resizeField` became "height:auto → refreshLayout() → getContentHeight() → clamp 72–180".

CSS moved the original border/radius/background/height/resize onto the host and the padding into the engine's `styles` (writing both would double the offset). Focus styling stays the host's existing box-shadow via `:focus-within`; the engine's own ring is turned off with `--pd-focus-ring: none`.

## Two measured surprises

1. **Talk notes were never 84px.** `styles.css` declared `.editor textarea { min-height:62px; padding:10px 12px; … }` (specificity 0,1,1) and `.note-input { min-height:84px; padding:12px 14px; … }` (0,1,0) — the first always won, so the talk note actually rendered at 62px with 10/12 padding. Parity therefore means 62px, and the dead 84px/12–14px declarations were removed rather than silently honored (that would have been a 22px visual change). Say the word if you want the designed 84px instead; it is a two-value change.

2. **`edit` on a note now submits the element's value, not the signal.** `pd-input` is deferred during IME composition, so save/Continue/`Cmd+Enter` read `handle.value()`; `ui/src/shared.tsx`, `TalkPage.tsx`, `SpecView.tsx` and `ui/uat/App.tsx` all do this. UAT's blur handler also re-syncs the draft before flushing.

## Evidence

- `pnpm ui:test:browser` — 7/7 in Chromium against the built assets with a mock API (`ui/tests/mock-server.mjs`): spec note 62px + fill + `.pd-key` highlight + raw-text save + drag 62→125px; talk note 62px + `Cmd/Ctrl+Enter` saving `第一行\n第二行` with no trailing newline; composer 35px → grows → one click submits once; UAT 72px → 180px cap with internal scroll → 2000-char cap → blur flush.
- `pnpm typecheck` ✔, `pnpm test` 70 files / 1201 tests ✔, `pnpm ui:typecheck` ✔, `pnpm ui:build` ✔, `pnpm ui:check` builds (its git-clean assertion can only pass once the tree is committed).
- `pi -p --no-extensions -e ./src/index.ts --tools ''` → `OK`.
- Bundle: review page JS 51.1 → 83.1 KB, UAT 39.7 → 84.9 KB (engine + foundation, ~10 KB gzip each).

## Notes / boundaries

- `vitest.config.ts` now excludes `ui/tests/**`: vitest's default include also matched the Playwright spec and failed on the `page` fixture.
- Not touched: the in-flight UAT/talk work in the same files (only the input wiring was edited around it), and any server/API/ledger code.
- The library side has one open gap recorded in `promptdown/.agents/memory/FUTURE.md` F1: WebKit browser tests could not run on this host (missing `libgtk-4-1` / `libgstreamer-plugins-bad1.0-0`); Chromium and Firefox are green there.
