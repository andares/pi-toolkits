/**
 * UAT prompt — the clustering work order and the phase banner.
 *
 * Runtime work orders are English, and acceptance items follow the project's
 * own documentation. The single documented exception is `buildRoundSummaryStep`:
 * the round summary is written in the page language the operator selected. No
 * other section names a language (see AGENTS.md, feature uat).
 *
 * The work order is a *contract about shape*, not a template to fill in. The
 * number that matters is the ratio: many change records collapse into few
 * acceptance items, because the operator verifies behaviour, not commits.
 *
 * The queue has two lanes. Records written by `record_change` carry a behaviour
 * sentence and cluster cheaply; older files have only a title, so clustering
 * them means opening every file. Only an explicit `/ask-uat legacy` pays that
 * cost — a default run stays in the cheap lane and says how much it left out.
 */
import type { PendingCandidate, UatItemView, UatState } from "./ledger.js";
import { langName, type UatLang } from "./language.js";

export interface KickoffInput {
	/** The records this run may cluster (already selected by the caller). */
	pending: readonly PendingCandidate[];
	openItems: readonly UatItemView[];
	maxCandidates: number;
	maxItems: number;
	/** The caller included historical (no-behaviour) records. */
	legacy?: boolean;
	/** Historical records this run still leaves out. */
	legacyRemaining?: number;
	/** Page language; the round-summary step is written in it. */
	lang: UatLang;
}

function describeCandidate(candidate: PendingCandidate): string {
	const parts = [
		`- ${candidate.id}`,
		`| ${candidate.title}`,
		candidate.behavior ? `| ${candidate.behavior}` : "| (no behaviour sentence — read the record)",
		candidate.hint ? `| hint: ${candidate.hint}` : "",
		candidate.area ? `| area: ${candidate.area}` : "",
	];
	return parts.filter((part) => part !== "").join(" ");
}

export function buildUatKickoff(input: KickoffInput): string {
	const fresh = input.pending.filter((candidate) => candidate.hasBehavior);
	const historical = input.pending.filter((candidate) => !candidate.hasBehavior);
	const shownFresh = fresh.slice(0, input.maxCandidates);
	const shownHistorical = historical.slice(0, Math.max(0, input.maxCandidates - shownFresh.length));
	const existing =
		input.openItems.length === 0
			? "- (none)"
			: input.openItems
					.slice(0, 20)
					.map((item) => `- ${item.id} | ${item.title} | ${item.summary}`)
					.join("\n");

	const lines = [
		"UAT clustering run.",
		"",
		"The operator is about to accept user-visible behaviour in the browser page that is now open.",
		"Turn the pending change records into a small number of acceptance items — not one item per record.",
		"",
		`Pending change records (${shownFresh.length}${fresh.length > shownFresh.length ? ` of ${fresh.length}` : ""}):`,
		...(shownFresh.length > 0 ? shownFresh.map(describeCandidate) : ["- (none)"]),
	];

	if (shownHistorical.length > 0) {
		lines.push(
			"",
			`Records without a behaviour line (${shownHistorical.length}${historical.length > shownHistorical.length ? ` of ${historical.length}` : ""}).`,
			"Open each file before you cluster it: the title alone is not a behaviour, and guessing one puts a wrong test in front of the operator.",
			...shownHistorical.map(describeCandidate),
		);
	}

	lines.push(
		"",
		"Already open acceptance items, including sent-back ones (link rework evidence here instead of duplicating):",
		existing,
		"",
		"Rules:",
		"- One item is one behaviour a person can verify by hand. If two records land on the same screen or the same command, they are one item unless the operator must test them separately.",
		"- summary: 2-3 sentences, user-facing. What can the operator now do, see, or stop worrying about. No file names, no function names, no implementation detail.",
		"- steps: 3-6 concrete steps (what to open, click, type, run) and the expected result of each.",
		"- edge: optional corner cases worth one quick try (empty input, wrong order, offline, permission denied).",
		"- skip: what NOT to test this round (internal refactors, renames, dependency bumps) — one short line.",
		"- Prefer `uat_item` op=\"link\" onto an existing open item over creating a near-duplicate.",
		`- Create at most ${input.maxItems} new items in this run; leftovers stay pending and show up next time.`,
		"- Call `uat_item` once per item (or per link). Do not edit the ledger by hand, and do not change code in this phase.",
	);

	lines.push("", buildRoundSummaryStep({ lang: input.lang }));
	lines.push(
		"",
		"- When you are done, reply with one line: how many items, links and summary rows you recorded.",
	);

	if (input.legacy !== true && (input.legacyRemaining ?? 0) > 0) {
		lines.push(
			"",
			`${input.legacyRemaining} record${input.legacyRemaining === 1 ? "" : "s"} without a behaviour line ${input.legacyRemaining === 1 ? "is" : "are"} not part of this run; \`/ask-uat legacy\` includes them.`,
		);
	}

	return lines.join("\n");
}

/** One line describing an item to the summarizer: id, title, summary, area, evidence. */
function describeItemForSummary(item: UatItemView): string {
	const records = `${item.reports.length} record${item.reports.length === 1 ? "" : "s"}`;
	return `- ${item.id} | ${item.title} | ${item.summary} | ${item.area ?? "no area"} | ${records}`;
}

/**
 * The round-summary step: one of the two work orders that name a target
 * language (the other is the fixed-bilingual changelog kickoff below).
 *
 * It is shared by the clustering turn (appended to `buildUatKickoff`) and the
 * Regenerate work order, so the two paths cannot drift apart. Everything else
 * the model is asked to write — acceptance items included — follows the
 * project's own documentation instead (see AGENTS.md, feature uat).
 */
export function buildRoundSummaryStep(input: { lang: UatLang }): string {
	return [
		"Round summary (one extra tool call):",
		"- Call `uat_features` once with the complete list. It becomes the `Shipped this round` tab the operator screenshots.",
		"- Report by module, the way an engineering lead reports upward: one row per module or area the round touched, never one row per change record, commit or test.",
		"- Each row's `text` is a short module headline, not a sentence: name the module and what it roughly gained, fixed or changed this round. Aim for about 10 Chinese characters and never more than 12 Chinese characters; in English keep it to a few words.",
		"- Put the concrete changes in `details` below — the few highlights inside the row a reader would care about, each a concrete change. Skip renames, dependency bumps and internal refactors, and do not enumerate every change record.",
		"- Do not pad the list and do not merge unrelated modules to hit a number: the list length follows the change set.",
		'- Every headline and detail has to stand alone: no "this", no "above", no reference to another row.',
		"- `items` on a row: the acceptance item ids it summarizes; they drive the record count under the row.",
		`- Language for this list: ${langName(input.lang)}.`,
	].join("\n");
}

/**
 * Regenerate work order (page button or `/ask-uat summary`): rewrite the list
 * from the round's current items. It must not touch item identity.
 */
export function buildRoundSummaryKickoff(input: {
	items: readonly UatItemView[];
	lang: UatLang;
}): string {
	return [
		"UAT round summary.",
		"",
		"Rewrite the `Shipped this round` list on the acceptance page for the round below.",
		"The operator screenshots that list and sends it to people who did not watch the work, so it has to read on its own.",
		"",
		"Items in this round (id | title | summary | area | records):",
		...(input.items.length === 0 ? ["- (none)"] : input.items.map(describeItemForSummary)),
		"",
		"Do not create, link, amend, merge or drop acceptance items in this turn: the summary is the only output.",
		"",
		buildRoundSummaryStep({ lang: input.lang }),
		"",
		"Reply with one line when the tool call is done.",
	].join("\n");
}

/** One candidate record handed to the changelog draft work order. */
export interface ChangelogCandidateInput {
	id: string;
	title: string;
	behavior?: string;
	hint?: string;
	area?: string;
}

/**
 * Changelog draft work order (page tab or its Regenerate button).
 *
 * This is the second and last work order that names a language: changelog
 * entries are fixed bilingual (Chinese top-level line, English sub-line), not
 * following the page language switch or the project's docs. See AGENTS.md,
 * feature uat, for the approved exception.
 */
export function buildChangelogKickoff(input: {
	candidates: readonly ChangelogCandidateInput[];
	existing: string;
}): string {
	const rows = input.candidates.map((candidate) => {
		const parts = [
			`- ${candidate.id}`,
			`| ${candidate.title}`,
			candidate.behavior ? `| ${candidate.behavior}` : "| (no behaviour sentence — read the record)",
			candidate.hint ? `| hint: ${candidate.hint}` : "",
			candidate.area ? `| area: ${candidate.area}` : "",
		];
		return parts.filter((part) => part !== "").join(" ");
	});

	return [
		"UAT changelog draft.",
		"",
		"Write the draft notes for the next release, shown on the acceptance page's `Changelog` tab.",
		"The operator reviews the draft there, excludes lines they do not want, and saves the rest into CHANGELOG.md or CHANGELOG.dev.md.",
		"",
		`Clustered change records not yet written to a changelog (${rows.length}):`,
		...(rows.length > 0 ? rows : ["- (none)"]),
		"",
		"Existing changelog files (do not repeat anything already covered here):",
		input.existing,
		"",
		"Rules:",
		"- One entry is one user-visible change. Merge records about the same behaviour; skip internal refactors, renames, dependency bumps and anything nobody outside the repo would notice.",
		"- Every entry has exactly two lines: `zh` is the top-level line in Simplified Chinese; `en` is the same sentence in English (rendered as an indented sub-line under it). Always both, for every entry.",
		"- No module prefix, no dash separator: state what changed. No newline inside either line, and keep each line short.",
		"- Each entry has to stand alone: no \"this\", no \"above\", no reference to another entry.",
		"- Put the change-record ids an entry covers in `reports`; every entry needs at least one.",
		"- The list length follows the change set: never pad it, and never merge unrelated changes to hit a number.",
		"- Call `uat_changelog` once with the complete draft. When nothing is worth a line this time, call it with an empty list.",
		"",
		"Reply with one line when the tool call is done.",
	].join("\n");
}

export const UAT_MODE_BANNER = [
	"[ASK-UAT — ACCEPTANCE]",
	"The operator is accepting behaviour on the page that is open in their browser.",
	"`uat_item` is active: create, link, amend, merge or drop acceptance items when asked.",
	"Each `UAT send-back` message is its own work order: hand it to a background `subagent` (do not pass `async: false`, do not call `subagent_wait`), then end your turn so the main session stays free for the next send-back. Do not implement the rework in the main session.",
	"When the subagent completes and wakes you: record the change with `record_change`, then link that record to the sent-back item with `uat_item` op=\"link\". Do not tick the item and do not create a new item for it.",
	"An item the operator sent back stays in the queue with their note — do not recreate it; link the rework evidence to it.",
	"Do not write the ledger or edit code by hand — the page writes check, reject and send events itself.",
].join("\n");

/** One-line status for the command notice. */
export function describeCounts(state: UatState): string {
	return `${state.counts.open} open · ${state.counts.sentBack} rejected · ${state.counts.checked} accepted · ${state.counts.pendingNew} new · ${state.counts.pendingLegacy} unlabeled`;
}
