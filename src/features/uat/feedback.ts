/**
 * UAT feedback — what the page's Continue sends to the agent.
 *
 * The message is deliberately lopsided: every rejected item gets a full block
 * (title, evidence, the operator's note), while accepted and undecided items
 * are reduced to two numbers. The agent already knows what it clustered; what
 * it cannot reconstruct is which items failed and why.
 *
 * The notes are the operator's words and are never truncated. The 2000-char
 * bound is enforced when the note is saved, not here, so this builder can
 * stay a pure, total function over the derived state.
 */
import type { UatItemView } from "./ledger.js";

/** How many evidence ids fit in one block before `+N more` takes over. */
export const MAX_RECORD_IDS = 3;

export interface UatFeedbackInput {
	readonly sentBack: readonly UatItemView[];
	readonly counts: {
		readonly checked: number;
		readonly open: number;
	};
}

function titleOf(item: UatItemView): string {
	const title = item.title.replace(/\s+/g, " ").trim();
	return title === "" ? "(untitled item)" : title;
}

function recordsLine(item: UatItemView): string {
	if (item.reports.length === 0) return "- records: (none)";
	const shown = item.reports.slice(0, MAX_RECORD_IDS).join(", ");
	const more = item.reports.length - MAX_RECORD_IDS;
	return `- records: ${shown}${more > 0 ? ` (+${more} more)` : ""}`;
}

/**
 * Keep a multi-line note inside its list item: the first line follows
 * `- note:` and continuation lines are indented by two spaces. An empty note
 * is rendered empty (the server refuses to deliver one) rather than inventing
 * placeholder text the operator never wrote.
 */
function noteBlock(note: string): string {
	const lines = note.replace(/\r\n?/g, "\n").split("\n");
	const [first = "", ...rest] = lines;
	return [`- note: ${first}`, ...rest.map((line) => `  ${line}`)].join("\n");
}

function block(item: UatItemView): string[] {
	const lines = [`### ${titleOf(item)}`, recordsLine(item)];
	if (item.spec !== undefined && item.spec !== "") lines.push(`- spec: ${item.spec}`);
	lines.push(noteBlock(item.rejectNote ?? ""));
	return lines;
}

export function buildUatFeedback(state: UatFeedbackInput): string {
	const rejected = state.sentBack;
	const counts = `Accepted: ${state.counts.checked} · Undecided: ${state.counts.open}.`;

	if (rejected.length === 0) {
		return [
			"## UAT — no items sent back",
			"",
			`${counts} Undecided items stay in the acceptance queue.`,
			"",
			"Continue with the next task.",
		].join("\n");
	}

	const lines = [
		`## UAT feedback — ${rejected.length} item${rejected.length === 1 ? "" : "s"} sent back`,
		"",
	];
	for (const item of rejected) {
		lines.push(...block(item), "");
	}
	lines.push(`${counts} The rejected items stay in the queue until they pass.`);
	lines.push("");
	lines.push(
		"Rework the sent-back items, record each change with record_change, and tell me to run /ask-uat again.",
	);
	return lines.join("\n");
}
