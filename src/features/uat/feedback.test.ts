import { describe, expect, it } from "vitest";
import { buildUatSendBack } from "./feedback.js";
import type { UatItemView } from "./ledger.js";

function item(overrides: Partial<UatItemView> = {}): UatItemView {
	return {
		id: "U-1",
		title: "Date column loses the year",
		summary: "Summary that must not be repeated in the send-back.",
		steps: [],
		edge: [],
		reports: ["2026-11-28_1042_sales-list-mode"],
		createdAt: "2026-12-03T10:00:00+08:00",
		evidenceUpdatedAt: "2026-12-03T10:00:00+08:00",
		reopened: false,
		missingReports: [],
		rejectedAt: "2026-12-03T11:00:00+08:00",
		rejectNote: "Refresh drops the year.",
		...overrides,
	};
}

describe("buildUatSendBack", () => {
	it("renders one item with id, capped records, spec, a multi-line note and delegation", () => {
		const message = buildUatSendBack(
			item({
				reports: ["a", "b", "c", "d", "e"],
				spec: "specs/sales-list.md",
				rejectNote: "Refresh drops the year.\nKeep the year and add a regression step.",
			}),
		);

		expect(message).toBe(
			[
				"## UAT send-back — Date column loses the year",
				"- item: U-1",
				"- records: a, b, c (+2 more)",
				"- spec: specs/sales-list.md",
				"- note: Refresh drops the year.",
				"  Keep the year and add a regression step.",
				"",
				"Delegate this rework to a background subagent; do not implement it in the main session.",
				'- Call `subagent` once with `agent: "worker"` (and the task above). Do not pass `async: false` and do not call `subagent_wait`.',
				"- After launching, end your turn so the main session stays free for the next send-back.",
				"- Each send-back is a separate work order: launch a new subagent for it; do not merge items.",
				'- When the subagent completes and wakes you: record the change with `record_change`, then link that record to this item with `uat_item` op="link" and item "U-1". Tell the operator to re-verify the item on the acceptance page. Do not tick the item and do not create a new item for it.',
				"- If `uat_item` is not active (the page was closed), only record the change and mention the link was skipped.",
			].join("\n"),
		);
	});

	it("falls back to a direct-fix instruction when the subagent tool is unavailable", () => {
		const message = buildUatSendBack(item(), { subagentAvailable: false });
		expect(message).toContain("- item: U-1");
		expect(message).toContain(
			"The `subagent` tool is not available in this session: implement this fix directly and say so in your reply.",
		);
		expect(message).not.toContain("Delegate this rework to a background subagent");
		expect(message).not.toContain('Call `subagent` once');
		expect(message).toContain('`uat_item` op="link" and item "U-1"');
		expect(message).toContain("- After implementing the fix: record the change");
		expect(message).not.toContain("When the subagent completes and wakes you");
	});

	it("keeps the operator's note verbatim, including a 2000-character note", () => {
		const note = "x".repeat(2000);
		const message = buildUatSendBack(item({ rejectNote: note }));
		expect(message).toContain(`- note: ${note}`);
		expect(message).not.toContain("…");
	});

	it("collapses newlines in a title and renders a missing evidence list honestly", () => {
		const message = buildUatSendBack(
			item({ title: "Date\ncolumn\tloses the year", reports: [] }),
		);
		expect(message).toContain("## UAT send-back — Date column loses the year");
		expect(message).toContain("- records: (none)");
		expect(message).not.toContain("- spec:");
	});

	it("does not repeat the item summary anywhere in the message", () => {
		const message = buildUatSendBack(item());
		expect(message).not.toContain("Summary that must not be repeated");
	});
});
