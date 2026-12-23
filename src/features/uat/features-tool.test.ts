/**
 * `uat_features` — the round summary writer.
 *
 * The tool is the only writer of the `Shipped this round` list, and the list is
 * what the operator screenshots: these tests pin the write shape (one event,
 * latest wins), the caps, and that a citation to an item that no longer exists
 * drops the citation instead of failing the whole list.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	appendEvent,
	deriveState,
	ledgerPath,
	newEventId,
	readEvents,
} from "./ledger.js";
import { registerUatFeaturesTool } from "./features-tool.js";
import {
	MAX_FEATURE_CHARS,
	MAX_FEATURE_DETAIL_CHARS,
	MAX_FEATURE_DETAILS,
	MAX_FEATURE_HEADLINE_HAN_CHARS,
	MAX_FEATURES_PER_ROUND,
	UAT_FEATURES_TOOL,
} from "./constants.js";

const fixedNow = new Date(2026, 11, 8, 13, 54);

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "uat-features-"));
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

function harness(options: { active?: boolean; batch?: string } = {}): ToolDef {
	let definition: ToolDef | undefined;
	const pi = {
		registerTool: (def: ToolDef & { name: string }) => {
			definition = def;
		},
	} as unknown as ExtensionAPI;
	registerUatFeaturesTool(pi, {
		isActive: () => options.active ?? true,
		currentBatch: () => options.batch,
		now: () => fixedNow,
		root: () => root,
	});
	if (!definition) {
		// The fake only captures registration; a missing definition is a wiring bug.
		throw new Error(`tool ${UAT_FEATURES_TOOL} was not registered`);
	}
	return definition;
}

const ctx = { cwd: "" } as unknown as ExtensionContext;

function row(
	text: string,
	items?: string[],
	area?: string,
	details?: string[],
): Record<string, unknown> {
	return { text, items, area, details };
}

describe("uat_features", () => {
	it("writes the whole list as one event bound to the current batch", async () => {
		appendEvent(ledgerPath(root), {
			v: 1,
			id: newEventId(fixedNow),
			ts: fixedNow.toISOString(),
			type: "item",
			item: "U-1",
			batch: "B-1",
			title: "One",
			summary: "Summary",
			reports: [],
		});
		const tool = harness({ batch: "B-1" });
		const result = await tool.execute(
			"t",
			{ features: [row("Alpha module", ["U-1"]), row("Beta module")] },
			undefined,
			undefined,
			ctx,
		);
		expect(result.isError).toBeFalsy();
		expect(result.content[0].text).toContain("Recorded 2 features for B-1");

		const { events } = readEvents(ledgerPath(root));
		const written = events.find((event) => event.type === "features");
		expect(written).toMatchObject({
			type: "features",
			batch: "B-1",
			features: [{ text: "Alpha module", items: ["U-1"] }, { text: "Beta module" }],
		});
		const state = deriveState([], events);
		expect(state.round.features.map((feature) => feature.text)).toEqual([
			"Alpha module",
			"Beta module",
		]);	});

	it("drops citations to items that no longer exist and says which", async () => {
		appendEvent(ledgerPath(root), {
			v: 1,
			id: newEventId(fixedNow),
			ts: fixedNow.toISOString(),
			type: "item",
			item: "U-1",
			batch: "B-1",
			title: "One",
			summary: "Summary",
			reports: [],
		});
		const tool = harness({ batch: "B-1" });
		const result = await tool.execute(
			"t",
			{ features: [row("Kept.", ["U-1", "U-ghost"])] },
			undefined,
			undefined,
			ctx,
		);
		expect(result.content[0].text).toContain("Dropped unknown item id: U-ghost.");
		const { events } = readEvents(ledgerPath(root));
		const features = events.find((event) => event.type === "features");
		expect(features).toMatchObject({ features: [{ items: ["U-1"] }] });
	});

	it("writes module rows with their highlights", async () => {
		const tool = harness({ batch: "B-2" });
		const result = await tool.execute(
			"t",
			{
				features: [
					row(
						"Payment refunds",
						[],
						"payment",
						[
							"Refunds can be issued from the order page.",
							"A refund no longer blocks the month close.",
						],
					),
				],
			},
			undefined,
			undefined,
			ctx,
		);
		expect(result.isError).toBeFalsy();
		const state = deriveState([], readEvents(ledgerPath(root)).events);
		expect(state.round.features[0]).toMatchObject({
			text: "Payment refunds",
			area: "payment",
			details: [
				"Refunds can be issued from the order page.",
				"A refund no longer blocks the month close.",
			],
		});
		expect(state.round.counts.details).toBe(2);
	});

	it("falls back to the latest batch when no clustering run is in flight", async () => {
		appendEvent(ledgerPath(root), {
			v: 1,
			id: newEventId(fixedNow),
			ts: fixedNow.toISOString(),
			type: "batch",
			batch: "B-old",
			candidates: 3,
		});
		const tool = harness();
		await tool.execute("t", { features: [row("Alpha.")] }, undefined, undefined, ctx);
		const { events } = readEvents(ledgerPath(root));
		expect(events.find((event) => event.type === "features")).toMatchObject({ batch: "B-old" });
	});

	it("refuses outside a UAT turn", async () => {
		const tool = harness({ active: false });
		const result = await tool.execute("t", { features: [row("Alpha.")] }, undefined, undefined, ctx);
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("no UAT run is open");
	});

	it("refuses an empty list and names the offending row", async () => {
		const tool = harness();
		expect(
			(await tool.execute("t", { features: [] }, undefined, undefined, ctx)).isError,
		).toBe(true);
		const blank = await tool.execute("t", { features: [row("Fine."), row("   ")] }, undefined, undefined, ctx);
		expect(blank.isError).toBe(true);
		expect(blank.content[0].text).toContain("row 2");
		expect(blank.content[0].text).toContain("empty headline");
	});

	it("caps Chinese headlines at 12 Han characters and ignores ASCII labels", async () => {
		const tool = harness();
		const withLabel = await tool.execute(
			"t",
			{ features: [row("ask-talk 新增规格评审开关")] },
			undefined,
			undefined,
			ctx,
		);
		expect(withLabel.isError).toBeFalsy();

		const exact = await tool.execute(
			"t",
			{ features: [row("权限模块新增审批修复若干")] },
			undefined,
			undefined,
			ctx,
		);
		expect(exact.isError).toBeFalsy();

		const long = await tool.execute(
			"t",
			{ features: [row("权限模块新增审批修复若干问题")] },
			undefined,
			undefined,
			ctx,
		);
		expect(long.isError).toBe(true);
		expect(long.content[0].text).toContain("row 1");
		expect(long.content[0].text).toContain(
			`never more than ${MAX_FEATURE_HEADLINE_HAN_CHARS}`,
		);
		const state = deriveState([], readEvents(ledgerPath(root)).events);
		expect(state.round.features.map((feature) => feature.text)).toEqual([
			"权限模块新增审批修复若干",
		]);
	});

	it("enforces the headline and row payload caps", async () => {
		const tool = harness();
		const long = await tool.execute(
			"t",
			{ features: [row("x".repeat(MAX_FEATURE_CHARS + 1))] },
			undefined,
			undefined,
			ctx,
		);
		expect(long.isError).toBe(true);
		expect(long.content[0].text).toContain(`limit is ${MAX_FEATURE_CHARS}`);

		const many = await tool.execute(
			"t",
			{
				features: Array.from({ length: MAX_FEATURES_PER_ROUND + 1 }, (_, index) =>
					row(`Feature ${index}.`),
				),
			},
			undefined,
			undefined,
			ctx,
		);
		expect(many.isError).toBe(true);
		expect(many.content[0].text).toContain("payload limit");
	});

	it("refuses an empty, long or over-count detail and names it", async () => {
		const tool = harness();
		const blank = await tool.execute(
			"t",
			{ features: [row("Alpha.", [], "ask", ["  "])] },
			undefined,
			undefined,
			ctx,
		);
		expect(blank.isError).toBe(true);
		expect(blank.content[0].text).toContain("detail 1 is empty");

		const long = await tool.execute(
			"t",
			{ features: [row("Alpha.", [], "ask", ["x".repeat(MAX_FEATURE_DETAIL_CHARS + 1)])] },
			undefined,
			undefined,
			ctx,
		);
		expect(long.isError).toBe(true);
		expect(long.content[0].text).toContain(`limit is ${MAX_FEATURE_DETAIL_CHARS}`);

		const many = await tool.execute(
			"t",
			{
				features: [
					row(
						"Alpha.",
						[],
						"ask",
						Array.from({ length: MAX_FEATURE_DETAILS + 1 }, (_, index) => `Detail ${index}.`),
					),
				],
			},
			undefined,
			undefined,
			ctx,
		);
		expect(many.isError).toBe(true);
		expect(many.content[0].text).toContain(`the limit is ${MAX_FEATURE_DETAILS}`);
	});

	it("replaces the previous list rather than appending to it", async () => {
		const tool = harness({ batch: "B-1" });
		await tool.execute("t", { features: [row("First list.")] }, undefined, undefined, ctx);
		await tool.execute("t", { features: [row("Second list.")] }, undefined, undefined, ctx);
		const state = deriveState([], readEvents(ledgerPath(root)).events);
		expect(state.round.features.map((feature) => feature.text)).toEqual(["Second list."]);
	});
});
