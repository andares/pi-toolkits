/**
 * `uat_changelog` — the Changelog tab draft writer.
 *
 * Pins the write shape (one event, latest wins, empty draft allowed), the
 * two-line bilingual entry contract, the caps, and that unknown record ids are
 * dropped with a mention instead of failing the whole draft.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { deriveState, ledgerPath, readEvents } from "./ledger.js";
import { registerUatChangelogTool } from "./changelog-tool.js";
import { listRecords, createRecord } from "./records.js";
import {
	MAX_CHANGELOG_ENTRIES,
	MAX_CHANGELOG_LINE_CHARS,
	UAT_CHANGELOG_TOOL,
} from "./constants.js";

const fixedNow = new Date(2026, 11, 31, 12, 0);

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "uat-changelog-tool-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

interface ToolDef {
	execute: (
		id: string,
		params: Record<string, unknown>,
		signal?: unknown,
		update?: unknown,
		ctx?: ExtensionContext,
	) => Promise<{ content: Array<{ text: string }>; details: unknown; isError?: boolean }>;
}

function harness(options: { active?: boolean } = {}): ToolDef {
	let definition: ToolDef | undefined;
	const pi = {
		registerTool: (def: ToolDef & { name: string }) => {
			definition = def;
		},
	} as unknown as ExtensionAPI;
	registerUatChangelogTool(pi, {
		isActive: () => options.active ?? true,
		now: () => fixedNow,
		root: () => root,
	});
	if (!definition) {
		throw new Error(`tool ${UAT_CHANGELOG_TOOL} was not registered`);
	}
	return definition;
}

const ctx = { cwd: "" } as unknown as ExtensionContext;

function entry(zh: string, en: string, reports: string[]): Record<string, unknown> {
	return { zh, en, reports };
}

describe("uat_changelog", () => {
	it("refuses when no UAT run is open", async () => {
		const tool = harness({ active: false });
		const result = await tool.execute("call", { entries: [] }, undefined, undefined, ctx);
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("no UAT run is open");
	});

	it("writes the whole draft as one changelog event and deriveState shows it", async () => {
		const record = createRecord(root, {
			title: "ask-uat changelog tab",
			body: "body",
			now: fixedNow,
		}).entry;
		const tool = harness();
		const result = await tool.execute(
			"call",
			{
				entries: [
					entry("新增 Changelog 页签。", "Adds a Changelog tab.", [record.id]),
				],
			},
			undefined,
			undefined,
			ctx,
		);
		expect(result.isError).toBeUndefined();
		expect(result.details).toEqual({ entries: 1 });

		const { events, skipped } = readEvents(ledgerPath(root));
		expect(skipped).toBe(0);
		expect(events).toHaveLength(1);
		const state = deriveState(listRecords(root), events);
		expect(state.changelog.draft).toEqual([
			{ zh: "新增 Changelog 页签。", en: "Adds a Changelog tab.", reports: [record.id] },
		]);
		expect(state.changelog.hasDraft).toBe(true);
	});

	it("accepts an empty draft and a second call replaces the first", async () => {
		const record = createRecord(root, {
			title: "something",
			body: "body",
			now: fixedNow,
		}).entry;
		const tool = harness();
		await tool.execute(
			"call",
			{ entries: [entry("第一条", "First", [record.id])] },
			undefined,
			undefined,
			ctx,
		);
		await tool.execute(
			"call",
			{ entries: [entry("第二条", "Second", [record.id])] },
			undefined,
			undefined,
			ctx,
		);
		const first = deriveState(listRecords(root), readEvents(ledgerPath(root)).events);
		expect(first.changelog.draft.map((row) => row.zh)).toEqual(["第二条"]);

		const result = await tool.execute("call", { entries: [] }, undefined, undefined, ctx);
		expect(result.isError).toBeUndefined();
		const second = deriveState(listRecords(root), readEvents(ledgerPath(root)).events);
		expect(second.changelog.draft).toEqual([]);
		expect(second.changelog.hasDraft).toBe(true);
	});

	it("rejects empty lines, multi-line text and over-long lines without writing", async () => {
		const record = createRecord(root, { title: "x", body: "b", now: fixedNow }).entry;
		const tool = harness();
		const cases: Array<[string, string]> = [
			["", "English"],
			["中文", "  "],
			["第一行\n第二行", "English"],
			["中文", "line one\nline two"],
			["长".repeat(MAX_CHANGELOG_LINE_CHARS + 1), "English"],
			["中文", "x".repeat(MAX_CHANGELOG_LINE_CHARS + 1)],
		];
		for (const [zh, en] of cases) {
			const result = await tool.execute(
				"call",
				{ entries: [entry(zh, en, [record.id])] },
				undefined,
				undefined,
				ctx,
			);
			expect(result.isError).toBe(true);
		}
		expect(readEvents(ledgerPath(root)).events).toHaveLength(0);
	});

	it("drops unknown record ids and mentions them; an entry left with none fails", async () => {
		const record = createRecord(root, { title: "x", body: "b", now: fixedNow }).entry;
		const tool = harness();
		const result = await tool.execute(
			"call",
			{
				entries: [entry("有一条", "One entry", [record.id, "ghost-id"])],
			},
			undefined,
			undefined,
			ctx,
		);
		expect(result.isError).toBeUndefined();
		expect(result.content[0].text).toContain("ghost-id");
		const state = deriveState(listRecords(root), readEvents(ledgerPath(root)).events);
		expect(state.changelog.draft[0]?.reports).toEqual([record.id]);

		const failed = await tool.execute(
			"call",
			{ entries: [entry("只有幽灵", "Ghost only", ["ghost-id"])] },
			undefined,
			undefined,
			ctx,
		);
		expect(failed.isError).toBe(true);
		expect(failed.content[0].text).toContain("entry 1");
	});

	it("refuses more than the payload guard in one call", async () => {
		const record = createRecord(root, { title: "x", body: "b", now: fixedNow }).entry;
		const tool = harness();
		const entries = Array.from({ length: MAX_CHANGELOG_ENTRIES + 1 }, (_, index) =>
			entry(`第 ${index} 条`, `Entry ${index}`, [record.id]),
		);
		const result = await tool.execute("call", { entries }, undefined, undefined, ctx);
		expect(result.isError).toBe(true);
		expect(readEvents(ledgerPath(root)).events).toHaveLength(0);
	});
});
