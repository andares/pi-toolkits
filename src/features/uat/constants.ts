/**
 * UAT feature — names and limits in one place.
 *
 * The limits are about *legibility*, not throughput: an acceptance page that
 * shows sixty items is a page nobody reads. A run therefore clusters at most
 * `MAX_ITEMS_PER_RUN` items from at most `MAX_CANDIDATES_PER_RUN` records, and
 * says out loud how many records are still waiting.
 */
export const UAT_COMMAND = "ask-uat";
export const RECORD_CHANGE_TOOL = "record_change";
export const UAT_ITEM_TOOL = "uat_item";
export const UAT_FEATURES_TOOL = "uat_features";
export const UAT_CHANGELOG_TOOL = "uat_changelog";

/** Records fed to the clustering turn in one run. */
export const MAX_CANDIDATES_PER_RUN = 40;
/** New items a single clustering turn may create. */
export const MAX_ITEMS_PER_RUN = 12;

/**
 * Payload guard for a round summary, not a target. The list follows the modules
 * a round touched, so a long round can legitimately carry more rows than a
 * short one; this bound only keeps one event from becoming a novel.
 */
export const MAX_FEATURES_PER_ROUND = 24;
/** Longest row headline (the module-level phrase), in characters. */
export const MAX_FEATURE_CHARS = 200;
/**
 * Hard cap on Han characters in a row headline: aim for about 10, never more
 * than 12. ASCII (product names, English words) does not count; English
 * headlines are kept short by the prompt instead of a character count.
 */
export const MAX_FEATURE_HEADLINE_HAN_CHARS = 12;
/** Payload guard for one changelog draft, not a target. */
export const MAX_CHANGELOG_ENTRIES = 24;
/** Longest single line (zh or en) of one changelog entry, in characters. */
export const MAX_CHANGELOG_LINE_CHARS = 400;
/** Existing changelog text handed to the model; longer files are truncated in the work order. */
export const MAX_CHANGELOG_FILE_CHARS = 12_000;

/** Most highlights a row may carry under its headline. */
export const MAX_FEATURE_DETAILS = 6;
/** Longest single detail line, in characters. */
export const MAX_FEATURE_DETAIL_CHARS = 160;

/** Close the page server after this long without a request (2 hours). */
export const UAT_IDLE_CLOSE_MS = 2 * 60 * 60 * 1000;
/** Longest remediation note the page may store for one rejection. */
export const MAX_REJECT_NOTE = 2000;
/** How often the server checks the ledger for changes written by another process. */
export const UAT_WATCH_MS = 1500;
/** Footer/status key (not rendered today; kept for symmetry with other features). */
export const UAT_STATUS_KEY = "uat-mode";
