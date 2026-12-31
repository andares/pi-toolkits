/**
 * UAT send-back — the per-item message delivered the moment the operator
 * presses Send back.
 *
 * Each message is one work order: the title, item id, evidence records (capped
 * at three), optional spec and the operator's note verbatim. The delegated
 * rework is explicit: the main session is told to launch a background subagent
 * (never `async: false` and never `subagent_wait`), end its turn so the next
 * send-back can arrive, and after the subagent wakes it, record the change and
 * link it back to this item with `uat_item`.
 *
 * The note is the operator's words and is never truncated. The 2000-char bound
 * is enforced when the note is saved, not here, so this builder stays a pure,
 * total function over one item.
 */
import type { UatItemView } from "./ledger.js";

/** How many evidence ids fit in one block before `+N more` takes over. */
export const MAX_RECORD_IDS = 3;

export interface SendBackOptions {
	/** False falls back to asking the main agent to do the fix directly. */
	readonly subagentAvailable: boolean;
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
 * is rendered empty (the server refuses to send one) rather than inventing
 * placeholder text the operator never wrote.
 */
function noteBlock(note: string): string {
	const lines = note.replace(/\r\n?/g, "\n").split("\n");
	const [first = "", ...rest] = lines;
	return [`- note: ${first}`, ...rest.map((line) => `  ${line}`)].join("\n");
}

function block(item: UatItemView): string[] {
	const lines = [`## UAT send-back — ${titleOf(item)}`, `- item: ${item.id}`, recordsLine(item)];
	if (item.spec !== undefined && item.spec !== "") lines.push(`- spec: ${item.spec}`);
	lines.push(noteBlock(item.rejectNote ?? ""));
	return lines;
}

const FINISH_STEPS = (itemId: string, subagentAvailable: boolean): string[] => [
	`- ${subagentAvailable ? "When the subagent completes and wakes you" : "After implementing the fix"}: record the change with \`record_change\`, then link that record to this item with \`uat_item\` op="link" and item "${itemId}". Tell the operator to re-verify the item on the acceptance page. Do not tick the item and do not create a new item for it.`,
	"- If `uat_item` is not active (the page was closed), only record the change and mention the link was skipped.",
];

export function buildUatSendBack(
	item: UatItemView,
	options: SendBackOptions = { subagentAvailable: true },
): string {
	const lines = [...block(item), ""];
	if (options.subagentAvailable) {
		lines.push(
			"Delegate this rework to a background subagent; do not implement it in the main session.",
			'- Call `subagent` once with `agent: "worker"` (and the task above). Do not pass `async: false` and do not call `subagent_wait`.',
			"- After launching, end your turn so the main session stays free for the next send-back.",
			"- Each send-back is a separate work order: launch a new subagent for it; do not merge items.",
			...FINISH_STEPS(item.id, true),
		);
	} else {
		lines.push(
			"The `subagent` tool is not available in this session: implement this fix directly and say so in your reply.",
			"- Each send-back is a separate work order; do not merge items.",
			...FINISH_STEPS(item.id, false),
		);
	}
	return lines.join("\n");
}
