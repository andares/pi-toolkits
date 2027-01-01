/**
 * ask-uat wiring: command, clustering tool, page server, toggle round-trip.
 *
 * The server is real (a checkbox write is only proven by an HTTP round-trip),
 * the browser opener is a fake, and the project root is injected so the test
 * never shells out to git.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionAPI, ExtensionContext, ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { setAskControl } from "../../lib/ask-control.js";
import { createGateHub, type GateHub } from "../../lib/gates.js";
import { registerUat, uatSummary } from "./index.js";
import {
	RECORD_CHANGE_TOOL,
	UAT_CHANGELOG_TOOL,
	UAT_COMMAND,
	UAT_FEATURES_TOOL,
	UAT_ITEM_TOOL,
} from "./constants.js";
import { appendEvent, ledgerPath, newEventId, type UatEvent } from "./ledger.js";
import { createRecord, isoMinute } from "./records.js";

/**
 * Distinct port per server, never reused inside this file.
 *
 * The HTTP clients keep connections alive, and those pools are keyed by port:
 * handing a new test a port whose previous server has just closed gives its
 * first request a dead socket ("socket hang up"). A counter is also immune to
 * the birthday collisions a narrow random range produces once the whole suite
 * runs under the 4-way compatibility matrix.
 */
let nextPort = 47_001;
function takePort(): number {
	nextPort += 3;
	return nextPort;
}

/**
 * Every timestamp in this file is derived from this one date. Headers carry the
 * machine's UTC offset, so writing the offset out by hand makes the assertion
 * pass only in the author's timezone (CI is UTC and caught exactly that).
 */
const fixedNow = new Date(2026, 10, 13, 21, 7);

let root: string;
let sessionId = "s-1";

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "uat-index-"));
	sessionId = `s-${Math.random().toString(36).slice(2, 8)}`;
	mkdirSync(join(root, ".agents/framework"), { recursive: true });
	writeFileSync(join(root, ".agents/framework/state.toml"), 'version = 1\ntool = "test"\n', "utf8");
	writeFileSync(join(root, "AGENTS.md"), "# demo\n", "utf8");
	mkdirSync(join(root, ".agents/memory"), { recursive: true });
	writeFileSync(join(root, ".agents/memory/README.md"), "# contract\n", "utf8");
	mkdirSync(join(root, ".agents/implementations"), { recursive: true });
});

afterEach(() => {
	setAskControl(undefined);
	rmSync(root, { recursive: true, force: true });
});

interface Harness {
	pi: ExtensionAPI;
	commands: Map<string, { handler: (args: string, ctx: ExtensionContext) => Promise<void> }>;
	tools: Map<
		string,
		{ execute: (id: string, params: Record<string, unknown>, a?: unknown, b?: unknown, ctx?: ExtensionContext) => Promise<{ content: Array<{ text: string }>; details: unknown; isError?: boolean }> }
	>;
	handlers: Record<string, Array<(event: { systemPrompt: string }, ctx?: ExtensionContext) => unknown>>;
	sendUserMessage: ReturnType<typeof vi.fn>;
	notify: ReturnType<typeof vi.fn>;
	confirm: ReturnType<typeof vi.fn>;
	openBrowser: ReturnType<typeof vi.fn>;
	gates: GateHub;
	setAllTools: (names: string[]) => void;
	activeTools: () => string[];
	ctx: ExtensionContext;
	shutdown: () => void;
}

function harness(): Harness {
	const commands = new Map<string, { handler: (args: string, ctx: ExtensionContext) => Promise<void> }>();
	const tools = new Map<string, never>();
	const handlers: Harness["handlers"] = {};
	let activeTools = ["read", "grep", "bash", "write", "edit"];
	let allTools = ["read", "bash", "write", "edit", "subagent"];
	const sendUserMessage = vi.fn();
	const gates = createGateHub();
	const pi = {
		registerCommand: (name: string, def: never) => commands.set(name, def),
		registerTool: (def: { name: string }) => tools.set(def.name, def as never),
		on: (type: string, handler: never) => {
			handlers[type] = [...(handlers[type] ?? []), handler];
		},
		getActiveTools: () => activeTools,
		getAllTools: () => allTools.map((name) => ({ name })),
		setActiveTools: (names: string[]) => {
			activeTools = names;
		},
		sendUserMessage,
	} as unknown as ExtensionAPI;
	const notify = vi.fn();
	const confirm = vi.fn(async () => true);
	const ctx = {
		cwd: root,
		hasUI: true,
		isIdle: () => true,
		ui: { notify, confirm },
		sessionManager: { getSessionId: () => sessionId },
	} as unknown as ExtensionContext;
	const openBrowser = vi.fn();
	registerUat(pi, gates, {
		openBrowser,
		root: (cwd) => cwd,
		now: () => fixedNow,
		portStart: takePort(),
		idleCloseMs: 0,
	});
	return {
		pi,
		commands,
		tools: tools as unknown as Harness["tools"],
		handlers,
		sendUserMessage,
		notify,
		confirm,
		openBrowser,
		gates,
		setAllTools: (names) => {
			allTools = names;
		},
		activeTools: () => activeTools,
		ctx,
		shutdown: () => {
			for (const handler of handlers.session_shutdown ?? []) handler({ systemPrompt: "" });
		},
	};
}

async function recordChange(h: Harness, title: string, behavior: string): Promise<string> {
	const result = await h.tools.get(RECORD_CHANGE_TOOL)!.execute(
		"t",
		{ title, body: "body", behavior },
		undefined,
		undefined,
		h.ctx,
	);
	return (result.details as { id: string }).id;
}

/** POST JSON the way the page does. */
async function post(url: string, path: string, body: unknown): Promise<{ status: number; body: any }> {
	const parsed = new URL(url);
	const token = parsed.searchParams.get("t") ?? "";
	return new Promise((resolve, reject) => {
		const req = request(
			{
				host: "127.0.0.1",
				port: Number(parsed.port),
				path,
				method: "POST",
				headers: { "content-type": "application/json", "x-plan-token": token },
				// Fresh socket per call: pooled sockets outlive the server that opened
				// them, and reusing one turns the next request into ECONNRESET.
				agent: false,
			},
			(res) => {
				const chunks: Buffer[] = [];
				res.on("data", (chunk: Buffer) => chunks.push(chunk));
				res.on("end", () =>
					resolve({
						status: res.statusCode ?? 0,
						body: JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"),
					}),
				);
			},
		);
		req.on("error", reject);
		req.write(JSON.stringify(body));
		req.end();
	});
}

async function get(url: string, path: string): Promise<any> {
	const parsed = new URL(url);
	const token = parsed.searchParams.get("t") ?? "";
	return new Promise((resolve, reject) => {
		const req = request(
			{
				host: "127.0.0.1",
				port: Number(parsed.port),
				path,
				method: "GET",
				headers: { "x-plan-token": token },
			},
			(res) => {
				const chunks: Buffer[] = [];
				res.on("data", (chunk: Buffer) => chunks.push(chunk));
				res.on("end", () =>
					resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")),
				);
			},
		);
		req.on("error", reject);
		req.end();
	});
}

describe("ask-uat command", () => {
	it("refuses a project without the framework", async () => {
		rmSync(join(root, ".agents/framework"), { recursive: true, force: true });
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("run /ask-init first"), "error");
		expect(h.openBrowser).not.toHaveBeenCalled();
	});

	it("refuses a half-installed framework and names the missing piece", async () => {
		rmSync(join(root, ".agents/memory/README.md"));
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining(".agents/memory/README.md"),
			"error",
		);
		expect(h.openBrowser).not.toHaveBeenCalled();
	});

	it("opens the page and dispatches clustering only when records are pending", async () => {
		const h = harness();
		await recordChange(h, "alpha change", "The operator sees alpha.");
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);

		expect(h.openBrowser).toHaveBeenCalledTimes(1);
		expect(h.activeTools()).toContain(UAT_ITEM_TOOL);
		expect(h.activeTools()).toContain(RECORD_CHANGE_TOOL);
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);
		expect(h.sendUserMessage.mock.calls[0][0]).toContain("alpha change");

		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		expect(h.activeTools()).not.toContain(UAT_ITEM_TOOL);
		h.shutdown();
	});

	it("does not dispatch a turn when nothing is pending", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		expect(h.openBrowser).toHaveBeenCalledTimes(1);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("0 new"), "info");
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("reopens the existing page instead of starting twice", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		await h.commands.get(UAT_COMMAND)!.handler("open", h.ctx);
		expect(h.openBrowser).toHaveBeenCalledTimes(2);
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("clusters newly pending records when the page is already open", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		await recordChange(h, "later change", "The operator sees the later thing.");
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		expect(h.sendUserMessage).toHaveBeenCalledWith(expect.stringContaining("later change"));
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("leaves records without a behaviour line out of a default run and points at legacy", async () => {
		const h = harness();
		await recordChange(h, "new change", "The operator sees the new thing.");
		createRecord(root, { title: "old file", body: "body", now: new Date(2026, 10, 1, 9, 0) });
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const kickoff = h.sendUserMessage.mock.calls[0][0] as string;
		expect(kickoff).toContain("new change");
		expect(kickoff).not.toContain("old file");
		expect(kickoff).toContain("/ask-uat legacy");
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("/ask-uat legacy puts records without a behaviour line into the work order", async () => {
		const h = harness();
		createRecord(root, { title: "old file", body: "body", now: new Date(2026, 10, 1, 9, 0) });
		await h.commands.get(UAT_COMMAND)!.handler("legacy", h.ctx);
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);
		const kickoff = h.sendUserMessage.mock.calls[0][0] as string;
		expect(kickoff).toContain("old file");
		expect(kickoff).toContain("read the record");
		expect(kickoff).toContain("Open each file before you cluster it");
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("removes phase tools on a session switch", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		expect(h.activeTools()).toContain(UAT_ITEM_TOOL);
		sessionId = "another-session";
		for (const handler of h.handlers.session_start ?? []) handler({ systemPrompt: "" }, h.ctx);
		expect(h.activeTools()).not.toContain(UAT_ITEM_TOOL);
		expect(h.activeTools()).toContain(RECORD_CHANGE_TOOL);
		h.shutdown();
	});

	it("exits consult mode deliberately and refuses to start during spec review", async () => {
		let consulting = true;
		setAskControl({ isActive: () => consulting, exit: () => { consulting = false; } });
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		expect(consulting).toBe(false);
		expect(h.openBrowser).toHaveBeenCalledTimes(1);
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);

		h.pi.setActiveTools([...h.activeTools(), "spec_submit"]);
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(expect.stringContaining("finish or approve the spec"), "warning");
		expect(h.openBrowser).toHaveBeenCalledTimes(1);
		h.shutdown();
	});

	it("keeps record_change out of read-only consult and spec-review phases", async () => {
		setAskControl({ isActive: () => true, exit: () => {} });
		const h = harness();
		for (const handler of h.handlers.before_agent_start ?? []) handler({ systemPrompt: "base" }, h.ctx);
		expect(h.activeTools()).not.toContain(RECORD_CHANGE_TOOL);
		const result = await h.tools.get(RECORD_CHANGE_TOOL)!.execute(
			"t",
			{ title: "forbidden", body: "body", behavior: "must not write" },
			undefined,
			undefined,
			h.ctx,
		);
		expect(result.isError).toBe(true);
		expect(existsSync(join(root, ".agents/implementations/2026-11-13_2107_forbidden.md"))).toBe(false);

		setAskControl(undefined);
		h.pi.setActiveTools([...h.activeTools(), "spec_submit"]);
		for (const handler of h.handlers.before_agent_start ?? []) handler({ systemPrompt: "base" }, h.ctx);
		expect(h.activeTools()).not.toContain(RECORD_CHANGE_TOOL);
		h.shutdown();
	});
});

describe("ask-uat --clean", () => {
	function seedItem(
		id: string,
		reports: string[],
		options: { checked?: boolean; rejected?: boolean } = {},
	): void {
		const file = ledgerPath(root);
		const at = new Date(2026, 10, 12, 12, 0);
		appendEvent(file, {
			v: 1,
			id: newEventId(at),
			ts: at.toISOString(),
			type: "item",
			item: id,
			title: id,
			summary: "summary",
			reports,
		});
		if (options.rejected) {
			appendEvent(file, {
				v: 1,
				id: newEventId(at),
				ts: at.toISOString(),
				type: "reject",
				item: id,
				note: "needs another look",
			});
		}
		if (options.checked) {
			appendEvent(file, {
				v: 1,
				id: newEventId(at),
				ts: at.toISOString(),
				type: "check",
				item: id,
			});
		}
	}

	function seedFeatures(items: string[]): void {
		const at = new Date(2026, 10, 12, 13, 0);
		appendEvent(ledgerPath(root), {
			v: 1,
			id: newEventId(at),
			ts: at.toISOString(),
			type: "features",
			features: [{ text: "one thing", items }],
		});
	}

	function seedMixedLedger(): { pendingId: string } {
		const accepted = createRecord(root, { title: "accepted", body: "body", now: new Date(2026, 10, 12, 9, 0) });
		const open = createRecord(root, { title: "open", body: "body", now: new Date(2026, 10, 12, 10, 0) });
		const rejected = createRecord(root, { title: "rejected", body: "body", now: new Date(2026, 10, 12, 11, 0) });
		const pending = createRecord(root, { title: "pending", body: "body", now: new Date(2026, 10, 12, 12, 0) });
		seedItem("U-accepted", [accepted.entry.id], { checked: true });
		seedItem("U-open", [open.entry.id]);
		seedItem("U-rejected", [rejected.entry.id], { rejected: true });
		seedFeatures(["U-accepted"]);
		return { pendingId: pending.entry.id };
	}

	it("retires unchecked items, unclustered records and the shipped list, then opens the page", async () => {
		const { pendingId } = seedMixedLedger();
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("--clean", h.ctx);

		expect(h.confirm).toHaveBeenCalledTimes(1);
		expect(h.confirm.mock.calls[0][0]).toBe("Clean acceptance queue");
		expect(h.confirm.mock.calls[0][1]).toContain("2 unchecked item(s)");
		expect(h.confirm.mock.calls[0][1]).toContain("1 unclustered record(s)");

		const summary = uatSummary(root);
		expect(summary.review).toEqual([]);
		expect(summary.pending).toEqual([]);
		expect(summary.checked.map((entry) => entry.id)).toEqual(["U-accepted"]);
		expect(summary.round.features).toEqual([]);
		expect(summary.retired.some((entry) => entry.id === pendingId && entry.reason === "dropped")).toBe(true);
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining("cleaned — 2 item(s) dropped, 1 record(s) retired."),
			"info",
		);
		expect(h.openBrowser).toHaveBeenCalledTimes(1);
		expect(h.sendUserMessage).not.toHaveBeenCalled();

		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("writes nothing when the confirmation is declined", async () => {
		const { pendingId } = seedMixedLedger();
		const before = readFileSync(ledgerPath(root), "utf8");
		const h = harness();
		h.confirm.mockResolvedValueOnce(false);
		await h.commands.get(UAT_COMMAND)!.handler("--clean", h.ctx);

		expect(readFileSync(ledgerPath(root), "utf8")).toBe(before);
		expect(h.openBrowser).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining("clean cancelled"),
			"info",
		);
		expect(uatSummary(root).pending.some((entry) => entry.id === pendingId)).toBe(true);
		h.shutdown();
	});

	it("skips the dialog when there is nothing to clean", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("--clean", h.ctx);
		expect(h.confirm).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining("nothing to clean"),
			"info",
		);
		h.shutdown();
	});

	it("refuses without a dialog-capable UI", async () => {
		seedMixedLedger();
		const h = harness();
		(h.ctx as { hasUI: boolean }).hasUI = false;
		await h.commands.get(UAT_COMMAND)!.handler("--clean", h.ctx);
		expect(h.confirm).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining("confirmation dialog"),
			"warning",
		);
		h.shutdown();
	});

	it("refuses while the agent is running", async () => {
		seedMixedLedger();
		const h = harness();
		(h.ctx as { isIdle: () => boolean }).isIdle = () => false;
		await h.commands.get(UAT_COMMAND)!.handler("--clean", h.ctx);
		expect(h.confirm).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining("still running"),
			"warning",
		);
		h.shutdown();
	});

	it("refuses during spec review", async () => {
		seedMixedLedger();
		const h = harness();
		h.pi.setActiveTools([...h.activeTools(), "spec_submit"]);
		await h.commands.get(UAT_COMMAND)!.handler("--clean", h.ctx);
		expect(h.confirm).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining("finish or approve the spec"),
			"warning",
		);
		h.shutdown();
	});
});

describe("record_change", () => {
	it("writes the canonical record and the candidate event", async () => {
		const h = harness();
		const result = await h.tools.get(RECORD_CHANGE_TOOL)!.execute(
			"t",
			{
				title: "Ask UAT lands",
				body: "## What\n\nDone.",
				behavior: "The operator opens /ask-uat and sees pending items.",
				hint: "run /ask-uat, tick one item",
			},
			undefined,
			undefined,
			h.ctx,
		);
		const text = result.content[0].text;
		expect(text).toContain("registered it for acceptance");
		const file = join(root, ".agents/implementations/2026-11-13_2107_ask-uat-lands.md");
		expect(existsSync(file)).toBe(true);
		const content = readFileSync(file, "utf8");
		expect(content.split("\n")[0]).toBe(`# ${isoMinute(fixedNow)} — Ask UAT lands`);
		expect(readFileSync(join(root, ".agents/uat/ledger.jsonl"), "utf8")).toContain("candidate");
		h.shutdown();
	});

	it("refuses outside a framework project", async () => {
		rmSync(join(root, ".agents/framework"), { recursive: true, force: true });
		const h = harness();
		const result = await h.tools.get(RECORD_CHANGE_TOOL)!.execute(
			"t",
			{ title: "x", body: "y", behavior: "z" },
			undefined,
			undefined,
			h.ctx,
		);
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("/ask-init");
		h.shutdown();
	});
});

describe("uat_item drop", () => {
	it("retires records by id without creating an item", async () => {
		const first = createRecord(root, { title: "docs only", body: "body", now: new Date(2026, 10, 12, 9, 0) });
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const result = await h.tools.get(UAT_ITEM_TOOL)!.execute(
			"t",
			{ op: "drop", reports: [first.entry.id], reason: "documentation only" },
			undefined,
			undefined,
			h.ctx,
		);
		expect(result.isError).toBeFalsy();
		expect(result.content[0].text).toContain("Retired 1 record");
		const state = uatSummary(root);
		expect(state.items).toEqual([]);
		expect(state.pending).toEqual([]);
		expect(state.counts.retired).toBe(1);
		expect(state.retired[0]).toMatchObject({ id: first.entry.id, reason: "dropped" });
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("rejects a drop that names nothing", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const result = await h.tools.get(UAT_ITEM_TOOL)!.execute(
			"t",
			{ op: "drop" },
			undefined,
			undefined,
			h.ctx,
		);
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("needs `item` or `reports`");
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("rejects a drop naming an unknown record", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const result = await h.tools.get(UAT_ITEM_TOOL)!.execute(
			"t",
			{ op: "drop", reports: ["2099-01-01_0000_ghost"] },
			undefined,
			undefined,
			h.ctx,
		);
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("Unknown change record");
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});
});

describe("page round-trip", () => {
	it("clusters an item, then accepts it through the API", async () => {
		const first = createRecord(root, {
			title: "alpha change",
			body: "body",
			now: new Date(2026, 10, 12, 9, 0),
		});
		const second = createRecord(root, {
			title: "beta change",
			body: "body",
			now: new Date(2026, 10, 12, 10, 0),
		});
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const url = h.openBrowser.mock.calls[0][0] as string;

		const created = await h.tools.get(UAT_ITEM_TOOL)!.execute(
			"t",
			{
				op: "create",
				title: "One behaviour",
				summary: "The operator can do the thing.",
				steps: ["open it", "see it"],
				reports: [first.entry.id, second.entry.id],
			},
			undefined,
			undefined,
			h.ctx,
		);
		expect(created.content[0].text).toContain("Created U-");

		let state = await get(url, "/api/state");
		expect(state.items).toHaveLength(1);
		expect(state.pending).toHaveLength(0);
		expect(state.counts.open).toBe(1);

		const itemId = state.items[0].id;
		const toggled = await post(url, "/api/toggle", { item: itemId, checked: true });
		expect(toggled.status).toBe(200);
		expect(toggled.body.state.checked).toHaveLength(1);

		state = await get(url, "/api/state");
		expect(state.checked[0].id).toBe(itemId);
		expect(uatSummary(root).counts.checked).toBe(1);

		// Evidence is reachable from the page.
		const report = await get(url, `/api/report?id=${encodeURIComponent(first.entry.id)}`);
		expect(report.text).toContain("alpha change");

		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("rejects a toggle for an unknown item", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const url = h.openBrowser.mock.calls[0][0] as string;
		const response = await post(url, "/api/toggle", { item: "U-nope", checked: true });
		expect(response.status).toBe(404);
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("rejects a malformed toggle instead of treating it as an uncheck", async () => {
		const first = createRecord(root, { title: "alpha", body: "body", now: new Date(2026, 10, 12, 9, 0) });
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const url = h.openBrowser.mock.calls[0][0] as string;
		const created = await h.tools.get(UAT_ITEM_TOOL)!.execute(
			"t",
			{ op: "create", title: "One", summary: "Summary", reports: [first.entry.id] },
			undefined,
			undefined,
			h.ctx,
		);
		const itemId = (created.details as { item: string }).item;
		const response = await post(url, "/api/toggle", { item: itemId, checked: "yes" });
		expect(response.status).toBe(400);
		expect(uatSummary(root).items[0]?.checkedAt).toBeUndefined();
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});

	it("gives same-minute same-title items distinct identities", async () => {
		const first = createRecord(root, { title: "alpha", body: "body", now: new Date(2026, 10, 12, 9, 0) });
		const second = createRecord(root, { title: "beta", body: "body", now: new Date(2026, 10, 12, 10, 0) });
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const params = (report: string) => ({ op: "create", title: "Same", summary: "Summary", reports: [report] });
		const one = await h.tools.get(UAT_ITEM_TOOL)!.execute("t", params(first.entry.id), undefined, undefined, h.ctx);
		const two = await h.tools.get(UAT_ITEM_TOOL)!.execute("t", params(second.entry.id), undefined, undefined, h.ctx);
		expect((one.details as { item: string }).item).not.toBe((two.details as { item: string }).item);
		expect(uatSummary(root).items).toHaveLength(2);
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});
});

describe("page exit and feedback", () => {
	const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

	async function openWithItem(h: Harness): Promise<{ url: string; itemId: string }> {
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const url = h.openBrowser.mock.calls[0][0] as string;
		const record = createRecord(root, {
			title: "alpha change",
			body: "body",
			now: new Date(2026, 10, 12, 9, 0),
		});
		const created = await h.tools.get(UAT_ITEM_TOOL)!.execute(
			"t",
			{
				op: "create",
				title: "One behaviour",
				summary: "The operator can do the thing.",
				reports: [record.entry.id],
			},
			undefined,
			undefined,
			h.ctx,
		);
		return { url, itemId: (created.details as { item: string }).item };
	}

	it("delivers one saved item as a steering message and keeps the page open", async () => {
		const h = harness();
		const { url, itemId } = await openWithItem(h);

		const sent = await post(url, "/api/send", { item: itemId, note: "fix the date" });
		expect(sent.status).toBe(200);
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);
		const [message, options] = h.sendUserMessage.mock.calls[0] as [
			string,
			{ deliverAs?: string } | undefined,
		];
		expect(options?.deliverAs).toBe("steer");
		expect(message).toContain("## UAT send-back — One behaviour");
		expect(message).toContain(`- item: ${itemId}`);
		expect(message).toContain("fix the date");
		expect(message).toContain("background subagent");
		expect(message).toContain("do not call `subagent_wait`");
		expect(message).toContain("record_change");
		expect(message).toContain('uat_item` op="link"');

		expect(h.activeTools()).toContain(UAT_ITEM_TOOL);
		const summary = uatSummary(root);
		expect(summary.items[0]?.deliveredAt).toBe(fixedNow.toISOString());
		expect(summary.counts.sentBack).toBe(1);
		expect((await get(url, "/api/state")).counts.sentBack).toBe(1);
		expect(h.notify).not.toHaveBeenCalledWith(expect.stringContaining("closed"), "info");
		h.shutdown();
	});

	it("falls back to a direct-fix message when the subagent tool is missing", async () => {
		const h = harness();
		h.setAllTools(["read", "bash", "write", "edit"]);
		const { url, itemId } = await openWithItem(h);
		const sent = await post(url, "/api/send", { item: itemId, note: "fix it directly" });
		expect(sent.status).toBe(200);
		const message = h.sendUserMessage.mock.calls[0][0] as string;
		expect(message).toContain("The `subagent` tool is not available in this session");
		expect(message).not.toContain("Delegate this rework to a background subagent");
		h.shutdown();
	});

	it("closes the phase without sending anything", async () => {
		const h = harness();
		const { url, itemId } = await openWithItem(h);
		await post(url, "/api/reject", { item: itemId, note: "fix the date" });

		const exited = await post(url, "/api/exit", {});
		expect(exited.status).toBe(200);
		await tick();
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.activeTools()).not.toContain(UAT_ITEM_TOOL);
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("closed"), "info");
		const summary = uatSummary(root);
		expect(summary.items[0]?.rejectNote).toBe("fix the date");
		expect(summary.items[0]?.deliveredAt).toBeUndefined();
		await expect(get(url, "/api/state")).rejects.toBeTruthy();
		h.shutdown();
	});

	it("allows sending while the agent is busy, but still refuses exit", async () => {
		const h = harness();
		const { url, itemId } = await openWithItem(h);
		const idle = (h.ctx as unknown as { isIdle: () => boolean });
		idle.isIdle = () => false;

		const sent = await post(url, "/api/send", { item: itemId, note: "fix it while busy" });
		expect(sent.status).toBe(200);
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);
		expect(h.sendUserMessage.mock.calls[0][1]).toEqual({ deliverAs: "steer" });
		expect((await post(url, "/api/exit", {})).status).toBe(409);
		expect(h.activeTools()).toContain(UAT_ITEM_TOOL);

		idle.isIdle = () => true;
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});
});

describe("main-session delegation guard", () => {
	function callEvent(toolName: string, input: Record<string, unknown>): ToolCallEvent {
		return { type: "tool_call", toolCallId: "t", toolName, input } as unknown as ToolCallEvent;
	}

	it("blocks waiting and foreground subagent launches only while /ask-uat is active", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);

		expect((await h.gates.handle(callEvent("subagent_wait", {}), h.ctx))?.reason).toContain(
			"do not block the main session",
		);
		expect(
			(await h.gates.handle(callEvent("subagent", { agent: "worker", async: false }), h.ctx))
				?.reason,
		).toContain("background");
		expect(
			(
				await h.gates.handle(
					callEvent("subagent_workflow", { script: "...", async: false }),
					h.ctx,
				)
			)?.reason,
		).toContain("background");
		expect(
			await h.gates.handle(callEvent("subagent", { agent: "worker" }), h.ctx),
		).toBeUndefined();
		expect(
			await h.gates.handle(callEvent("write", { path: "a.ts", content: "x" }), h.ctx),
		).toBeUndefined();

		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		expect(await h.gates.handle(callEvent("subagent_wait", {}), h.ctx)).toBeUndefined();
		expect(
			await h.gates.handle(callEvent("subagent", { agent: "worker", async: false }), h.ctx),
		).toBeUndefined();
		h.shutdown();
	});

	it("puts the background-subagent contract into the UAT system banner", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const results = (h.handlers.before_agent_start ?? []).map((handler) =>
			handler({ systemPrompt: "base" }, h.ctx),
		);
		const banner = results
			.map((result) => (result as { systemPrompt?: string } | undefined)?.systemPrompt ?? "")
			.join("\n");
		expect(banner).toContain("`UAT send-back` message");
		expect(banner).toContain("background `subagent`");
		expect(banner).toContain("record_change");
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.shutdown();
	});
});

describe("round summary and page language", () => {
	async function createItem(h: Harness): Promise<string> {
		const record = createRecord(root, {
			title: "alpha change",
			body: "body",
			now: new Date(2026, 10, 12, 9, 0),
		});
		const created = await h.tools.get(UAT_ITEM_TOOL)!.execute(
			"t",
			{
				op: "create",
				title: "One behaviour",
				summary: "The operator can do the thing.",
				reports: [record.entry.id],
			},
			undefined,
			undefined,
			h.ctx,
		);
		return (created.details as { item: string }).item;
	}

	it("ends the clustering work order with the summary step", async () => {
		const h = harness();
		await recordChange(h, "alpha change", "The operator sees alpha.");
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		const kickoff = h.sendUserMessage.mock.calls[0][0] as string;
		expect(kickoff).toContain("uat_features");
		expect(kickoff).toContain("Language for this list: English");
		expect(h.activeTools()).toContain(UAT_FEATURES_TOOL);

		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		expect(h.activeTools()).not.toContain(UAT_FEATURES_TOOL);
		h.shutdown();
	});

	it("writes the page language through --lang, including aliases", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("--lang zh-CN", h.ctx);
		expect(uatSummary(root).lang).toBe("cn");
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("Simplified Chinese"), "info");

		await h.commands.get(UAT_COMMAND)!.handler("--lang en", h.ctx);
		expect(uatSummary(root).lang).toBe("en");
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		h.shutdown();
	});

	it("refuses an unknown --lang and leaves the ledger alone", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("--lang fr", h.ctx);
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("cn or en"), "warning");
		expect(existsSync(join(root, ".agents/uat/ledger.jsonl"))).toBe(false);
		h.shutdown();
	});

	it("rewrites the list with the page closed and hands the tool back afterwards", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		await createItem(h);
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.sendUserMessage.mockClear();

		await h.commands.get(UAT_COMMAND)!.handler("summary", h.ctx);
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);
		const kickoff = h.sendUserMessage.mock.calls[0][0] as string;
		expect(kickoff).toContain("UAT round summary");
		expect(kickoff).toContain("One behaviour");
		expect(kickoff).toContain("Do not create, link, amend, merge or drop");
		expect(h.activeTools()).toContain(UAT_FEATURES_TOOL);

		for (const handler of h.handlers.agent_end ?? []) handler({ systemPrompt: "" }, h.ctx);
		expect(h.activeTools()).not.toContain(UAT_FEATURES_TOOL);
		const refused = await h.tools.get(UAT_FEATURES_TOOL)!.execute(
			"t",
			{ features: [{ text: "Late list." }] },
			undefined,
			undefined,
			h.ctx,
		);
		expect(refused.isError).toBe(true);
		h.shutdown();
	});

	it("says there is nothing to summarize on an empty project", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("summary", h.ctx);
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining("nothing to summarize"),
			"info",
		);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		h.shutdown();
	});

	it("refuses --lang and summary outside a framework project", async () => {
		rmSync(join(root, ".agents/framework"), { recursive: true, force: true });
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("--lang cn", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(expect.stringContaining("run /ask-init first"), "error");
		await h.commands.get(UAT_COMMAND)!.handler("summary", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(expect.stringContaining("run /ask-init first"), "error");
		h.shutdown();
	});

	it("targets the latest batch, not the batch of the previous summary", async () => {
		const h = harness();
		let stamp = 0;
		const write = (event: Record<string, unknown>): void => {
			appendEvent(ledgerPath(root), {
				v: 1,
				id: newEventId(fixedNow),
				ts: new Date(fixedNow.getTime() + stamp++ * 1000).toISOString(),
				...event,
			} as UatEvent);
		};
		write({ type: "batch", batch: "B-old", candidates: 1 });
		write({
			type: "item",
			item: "U-old",
			batch: "B-old",
			title: "Old behaviour",
			summary: "The old round.",
			reports: [],
		});
		write({
			type: "features",
			batch: "B-old",
			features: [{ text: "The old round.", items: ["U-old"] }],
		});
		write({ type: "batch", batch: "B-new", candidates: 1 });
		write({
			type: "item",
			item: "U-new",
			batch: "B-new",
			title: "New behaviour",
			summary: "The new round.",
			reports: [],
		});

		await h.commands.get(UAT_COMMAND)!.handler("summary", h.ctx);
		const kickoff = h.sendUserMessage.mock.calls[0][0] as string;
		expect(kickoff).toContain("New behaviour");
		expect(kickoff).not.toContain("Old behaviour");
		h.shutdown();
	});

	it("revokes the summary grant when the dispatch itself fails", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		await createItem(h);
		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		h.sendUserMessage.mockImplementationOnce(() => {
			throw new Error("send failed");
		});

		await expect(h.commands.get(UAT_COMMAND)!.handler("summary", h.ctx)).rejects.toThrow(
			"send failed",
		);
		expect(h.activeTools()).not.toContain(UAT_FEATURES_TOOL);
		const refused = await h.tools.get(UAT_FEATURES_TOOL)!.execute(
			"t",
			{ features: [{ text: "Must not be written." }] },
			undefined,
			undefined,
			h.ctx,
		);
		expect(refused.isError).toBe(true);
		h.shutdown();
	});
});

describe("changelog tab wiring", () => {
	async function createItem(h: Harness, title = "alpha change"): Promise<string> {
		const report = await recordChange(h, title, "The operator sees the change.");
		const created = await h.tools.get(UAT_ITEM_TOOL)!.execute(
			"t",
			{
				op: "create",
				title: "One behaviour",
				summary: "The operator can do the thing.",
				reports: [report],
			},
			undefined,
			undefined,
			h.ctx,
		);
		return (created.details as { item: string }).item;
	}

	it("drafts entries from clustered records and writes them into the changelog", async () => {
		writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n\n## Unreleased\n", "utf8");
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		await createItem(h);
		const url = h.openBrowser.mock.calls[0][0] as string;
		h.sendUserMessage.mockClear();

		// Page asks for a draft while idle.
		const generated = await post(url, "/api/changelog/generate", {});
		expect(generated.status).toBe(200);
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);
		const kickoff = h.sendUserMessage.mock.calls[0][0] as string;
		expect(kickoff).toContain("UAT changelog draft");
		expect(kickoff).toContain("CHANGELOG.md");
		expect(kickoff).toContain("Simplified Chinese");
		expect(h.activeTools()).toContain(UAT_CHANGELOG_TOOL);

		// The model answers through the tool.
		const report = uatSummary(root).changelog.candidates[0] as string;
		const wrote = await h.tools.get(UAT_CHANGELOG_TOOL)!.execute(
			"t",
			{ entries: [{ zh: "新增 Changelog 页签。", en: "Adds a Changelog tab.", reports: [report] }] },
			undefined,
			undefined,
			h.ctx,
		);
		expect(wrote.isError).toBeUndefined();

		const state = await get(url, "/api/state");
		expect(state.changelog.draft).toHaveLength(1);
		expect(state.changelog.files.main.unreleased.entries).toEqual([]);

		const written = await post(url, "/api/changelog/write", {
			target: "unreleased",
			entries: state.changelog.draft,
		});
		expect(written.status).toBe(200);
		expect(written.body.state.changelog.draft).toEqual([]);
		expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toBe(
			"# Changelog\n\n## Unreleased\n\n- 新增 Changelog 页签。\n  - Adds a Changelog tab.\n",
		);
		expect(written.body.state.changelog.candidates).toBe(0);

		// Nothing left to draft: the route refuses without dispatching a turn.
		h.sendUserMessage.mockClear();
		const again = await post(url, "/api/changelog/generate", {});
		expect(again.status).toBe(400);
		expect(again.body.code).toBe("no-candidates");
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		h.shutdown();
	});

	it("revokes the changelog grant after the turn when the phase is closed", async () => {
		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("", h.ctx);
		await createItem(h);
		const url = h.openBrowser.mock.calls[0][0] as string;
		const generated = await post(url, "/api/changelog/generate", {});
		expect(generated.status).toBe(200);
		expect(h.activeTools()).toContain(UAT_CHANGELOG_TOOL);

		await h.commands.get(UAT_COMMAND)!.handler("off", h.ctx);
		for (const handler of h.handlers.agent_end ?? []) handler({ systemPrompt: "" }, h.ctx);
		expect(h.activeTools()).not.toContain(UAT_CHANGELOG_TOOL);
		const refused = await h.tools.get(UAT_CHANGELOG_TOOL)!.execute(
			"t",
			{ entries: [] },
			undefined,
			undefined,
			h.ctx,
		);
		expect(refused.isError).toBe(true);
		h.shutdown();
	});

	it("--clean clears the draft but keeps the write ledger", async () => {
		const writtenRecord = createRecord(root, {
			title: "already written",
			body: "body",
			now: new Date(2026, 10, 12, 9, 0),
		});
		const draftRecord = createRecord(root, {
			title: "still draft",
			body: "body",
			now: new Date(2026, 10, 12, 10, 0),
		});
		appendEvent(ledgerPath(root), {
			v: 1,
			id: "e-c1",
			ts: fixedNow.toISOString(),
			type: "item",
			item: "U-1",
			title: "One behaviour",
			summary: "The operator can do the thing.",
			reports: [writtenRecord.entry.id, draftRecord.entry.id],
		});
		appendEvent(ledgerPath(root), {
			v: 1,
			id: "e-c2",
			ts: fixedNow.toISOString(),
			type: "check",
			item: "U-1",
		});
		appendEvent(ledgerPath(root), {
			v: 1,
			id: "e-c3",
			ts: fixedNow.toISOString(),
			type: "changelog",
			entries: [
				{ zh: "已写入", en: "Written", reports: [writtenRecord.entry.id] },
				{ zh: "草稿", en: "Draft", reports: [draftRecord.entry.id] },
			],
		});
		appendEvent(ledgerPath(root), {
			v: 1,
			id: "e-c4",
			ts: fixedNow.toISOString(),
			type: "changelog-write",
			target: "unreleased",
			file: "CHANGELOG.md",
			entries: [{ zh: "已写入", en: "Written", reports: [writtenRecord.entry.id] }],
		});

		const h = harness();
		await h.commands.get(UAT_COMMAND)!.handler("--clean", h.ctx);
		const state = uatSummary(root);
		expect(state.changelog.draft).toEqual([]);
		expect(state.changelog.hasDraft).toBe(true);
		expect(state.changelog.written).toEqual([writtenRecord.entry.id]);
		expect(state.changelog.candidates).toEqual([draftRecord.entry.id]);
		h.shutdown();
	});
});
