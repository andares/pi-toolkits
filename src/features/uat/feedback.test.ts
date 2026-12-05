import { describe, expect, it } from "vitest";
import { buildUatFeedback } from "./feedback.js";
import type { UatItemView } from "./ledger.js";

function item(overrides: Partial<UatItemView> = {}): UatItemView {
	return {
		id: "U-1",
		title: "Date column loses the year",
		summary: "Summary that must not be repeated in the feedback.",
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

const counts = { checked: 4, open: 5 };

describe("buildUatFeedback", () => {
	it("renders every rejected item with records, spec and a multi-line note", () => {
		const message = buildUatFeedback({
			sentBack: [
				item({
					title: "Date column loses the year",
					reports: ["a", "b", "c", "d", "e"],
					spec: "specs/sales-list.md",
					rejectNote: "Refresh drops the year.\nKeep the year and add a regression step.",
				}),
				item({
					id: "U-2",
					title: "Export header order",
					reports: ["2026-12-02_1120_export-columns"],
					rejectNote: "The total row moved above the header; keep the header first.",
				}),
			],
			counts,
		});

		expect(message).toBe(
			[
				"## UAT feedback — 2 items sent back",
				"",
				"### Date column loses the year",
				"- records: a, b, c (+2 more)",
				"- spec: specs/sales-list.md",
				"- note: Refresh drops the year.",
				"  Keep the year and add a regression step.",
				"",
				"### Export header order",
				"- records: 2026-12-02_1120_export-columns",
				"- note: The total row moved above the header; keep the header first.",
				"",
				"Accepted: 4 · Undecided: 5. The rejected items stay in the queue until they pass.",
				"",
				"Rework the sent-back items, record each change with record_change, and tell me to run /ask-uat again.",
			].join("\n"),
		);
	});

	it("uses the singular header and caps records at three", () => {
		const message = buildUatFeedback({
			sentBack: [item({ reports: ["one", "two", "three", "four"] })],
			counts,
		});
		expect(message).toContain("## UAT feedback — 1 item sent back");
		expect(message).toContain("- records: one, two, three (+1 more)");
		expect(message).not.toContain("- spec:");
	});

	it("says nothing was sent back without inventing rejection blocks", () => {
		const message = buildUatFeedback({ sentBack: [], counts });
		expect(message).toBe(
			[
				"## UAT — no items sent back",
				"",
				"Accepted: 4 · Undecided: 5. Undecided items stay in the acceptance queue.",
				"",
				"Continue with the next task.",
			].join("\n"),
		);
	});

	it("keeps the operator's note verbatim, including a 2000-character note", () => {
		const note = "x".repeat(2000);
		const message = buildUatFeedback({ sentBack: [item({ rejectNote: note })], counts });
		expect(message).toContain(`- note: ${note}`);
		expect(message).not.toContain("…");
	});

	it("collapses newlines in a title and renders a missing evidence list honestly", () => {
		const message = buildUatFeedback({
			sentBack: [item({ title: "Date\ncolumn\tloses the year", reports: [] })],
			counts,
		});
		expect(message).toContain("### Date column loses the year");
		expect(message).toContain("- records: (none)");
	});

	it("does not repeat the item summary anywhere in the message", () => {
		const message = buildUatFeedback({ sentBack: [item()], counts });
		expect(message).not.toContain("Summary that must not be repeated");
	});
});
