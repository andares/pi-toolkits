# 2026-12-11T03:23+08:00 — ask-uat: write send-back notes once, never on a timer

崔总 reported that the send-back note box saved on a timer and, while typing fast, kept deleting what had just been typed.

## Diagnosis (Playwright, real build + mock server)

The 500 ms debounce itself was not what ate characters; the response was. Every note write (`POST /api/reject`) returns a fresh state snapshot, `applyState` installs it, and the list is `<For each={review()}>` — keyed by **object reference**, so a new snapshot replaced every row, including the `<pd-editor>` being typed in. Measured on the mock: type `abc`, wait 900 ms → the inner `<textarea>` is a different node, focus restored, caret moved to the end. With the caret placed at 5 and one save, it came back at 62 (end of the text). An IME composition in the same window is destroyed with the element. Separately, each typing pause appended a whole `reject` event to the ledger, and the box showed `saving…` / `saved`.

## Change

- `ui/uat/App.tsx` — removed the 500 ms debounce, the `saving` state and both indicators, `clearSaveTimers`, `cancelSave`, `scheduleSave`; `onInput` now only updates the draft, `onBlur` only syncs the draft from the element (no write). Notes are written exactly once by an explicit action: `Hide note`, ticking the item, `Undo rejection`, `Continue`, `Close & exit` (all of these already called `flushNote`).
- The list memo pins the item object while its editor is open (`rowsById`), so a state refresh — language switch, manual refresh, another page's change — keeps the row's DOM and the operator's caret. Other fields of a pinned row stay as loaded when the editor opened; the note is taken from `drafts`, so nothing visible is stale.
- Copy: `savingNote` and `saved` removed from both tables; `noteHint`, `notesSavedAsYouType` and the "How this works" step now say the note is written when hidden/submitted.
- `ui/tests/mock-server.mjs` records `GET /api/state` so a test can prove a refresh really happened.

## Evidence

- `pnpm typecheck`, `pnpm ui:typecheck` green; `pnpm test` 70 files / 1212 tests green.
- `pnpm ui:test:browser` 12/12 green. New/rewritten cases: typing for 1.2 s produces no `/api/reject` beyond the empty send-back write, `Hide note` writes once and `Continue` only delivers; after a header refresh the editor is the **same node** with caret 5 and value `0123456789`; hiding still saves the element's text when a composition never wrote the signal.
- Teeth check: reverting the `review` memo to `state()?.review` makes the refresh case fail on `sameNode=false`.
