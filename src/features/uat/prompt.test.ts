/**
 * ask-uat prompts — the round summary is the only place that names a language.
 *
 * The repository forbids telling the model which language to write in (see
 * AGENTS.md). The UAT round summary is the documented exception: the operator
 * picks the page language, and the list they screenshot must be written in it.
 * These tests pin the exception to the summary step so it cannot spread into
 * the clustering rules or the acceptance items.
 */
import { describe, expect, it } from "vitest";
import type { PendingCandidate, UatItemView } from "./ledger.js";
import { buildRoundSummaryKickoff, buildRoundSummaryStep, buildUatKickoff } from "./prompt.js";

function pending(id: string, behavior?: string): PendingCandidate {
	return {
		id,
		path: `.agents/implementations/${id}.md`,
		title: id,
		firstLine: id,
		epochMs: 0,
		canonical: true,
		nameHasTime: true,
		slug: id,
		hasBehavior: behavior !== undefined,
		...(behavior === undefined ? {} : { behavior }),
	};
}

function item(id: string): UatItemView {
	return {
		id,
		title: "One behaviour",
		summary: "The operator can do the thing.",
		steps: [],
		edge: [],
		reports: ["2026-11-13_2107_alpha"],
		createdAt: "2026-11-13T21:07:00+08:00",
		evidenceUpdatedAt: "2026-11-13T21:07:00+08:00",
		reopened: false,
		missingReports: [],
		area: "permission",
	};
}

function kickoff(lang: "en" | "cn"): string {
	return buildUatKickoff({
		pending: [pending("2026-11-13_2107_alpha", "The operator sees alpha.")],
		openItems: [],
		maxCandidates: 40,
		maxItems: 12,
		lang,
	});
}

describe("clustering work order", () => {
	it("ends with the round-summary step", () => {
		const text = kickoff("en");
		expect(text).toContain("uat_features");
		expect(text).toContain("Round summary");
		expect(text.indexOf("Round summary")).toBeGreaterThan(text.indexOf("alpha"));
		expect(text).toContain("When you are done, reply with one line");
	});

	it("names the language only inside the summary step", () => {
		const text = kickoff("cn");
		const header = text.slice(0, text.indexOf("Round summary"));
		expect(header).not.toMatch(/language/i);
		expect(text).toContain("Language for this list: Simplified Chinese");
		expect(kickoff("en")).toContain("Language for this list: English");
	});

	it("keeps the item rules free of language instructions", () => {
		const step = buildRoundSummaryStep({ lang: "cn" });
		const withoutStep = kickoff("cn").replace(step, "");
		expect(withoutStep).not.toMatch(/language/i);
	});

	it("asks for short module headlines and highlights instead of a row quota", () => {
		const step = buildRoundSummaryStep({ lang: "en" });
		expect(step).toContain("Report by module");
		expect(step).toContain("short module headline");
		expect(step).toContain("10 Chinese characters");
		expect(step).toContain("never more than 12 Chinese characters");
		expect(step).toContain("`details`");
		expect(step).toContain("list length follows the change set");
		expect(step).not.toContain("6-14");
		expect(step).not.toContain("never more than 16");
		expect(step).not.toContain("shared direction");
		expect(step).not.toContain("one or two core features");
	});
});

describe("round summary kickoff", () => {
	it("lists the round's items and forbids touching item identity", () => {
		const text = buildRoundSummaryKickoff({
			items: [item("U-20261113-2107-one-abc123")],
			lang: "en",
		});
		expect(text).toContain("U-20261113-2107-one-abc123");
		expect(text).toContain("The operator can do the thing.");
		expect(text).toContain("permission");
		expect(text).toContain("Do not create, link, amend, merge or drop");
		expect(text).toContain("Language for this list: English");
	});

	it("uses the selected language and asks for a one-line reply", () => {
		const text = buildRoundSummaryKickoff({ items: [item("U-1")], lang: "cn" });
		expect(text).toContain("Language for this list: Simplified Chinese");
		expect(text.endsWith("Reply with one line when the tool call is done.")).toBe(true);
	});

	it("says so when the round is empty instead of inventing rows", () => {
		const text = buildRoundSummaryKickoff({ items: [], lang: "en" });
		expect(text).toContain("- (none)");
	});
});
