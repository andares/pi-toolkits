/**
 * UAT server routes — the page's exit and send-back surface.
 *
 * These tests drive the HTTP server directly (the same way the browser page
 * does) with a project root that already has one acceptance item. The index
 * wiring tests live in `index.test.ts`; this file pins the route-level rules:
 * note bounds, the empty-note hard gate, the busy guard and the closing lock.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appendEvent, ledgerPath, newEventId } from "./ledger.js";
import { createRecord } from "./records.js";
import { startUatServer, type UatServerHandle } from "./server.js";

/**
 * Distinct port per server, never reused inside this file.
 *
 * The HTTP clients keep connections alive, and those pools are keyed by port:
 * handing a new test a port whose previous server has just closed gives its
 * first request a dead socket ("socket hang up"). No `portAttempts` is passed
 * on purpose: the default walks the whole 47xx block, so four concurrent
 * compatibility sandboxes running this same file never collide on one fixed
 * port — a single-port server is what made 1.5.x/1.6.x flake in the matrix.
 */
let nextPort = 47_501;
function takePort(): number {
	nextPort += 3;
	return nextPort;
}

const fixedNow = new Date(2026, 11, 3, 12, 0);

let root: string;
let handle: UatServerHandle | undefined;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "uat-server-"));
	const record = createRecord(root, {
		title: "alpha change",
		body: "body",
		now: new Date(2026, 11, 3, 9, 0),
	});
	appendEvent(ledgerPath(root), {
		v: 1,
		id: newEventId(fixedNow),
		ts: fixedNow.toISOString(),
		type: "item",
		item: "U-1",
		title: "One behaviour",
		summary: "The operator can do the thing.",
		reports: [record.entry.id],
	});
});

afterEach(async () => {
	await handle?.close("test");
	handle = undefined;
	rmSync(root, { recursive: true, force: true });
});

async function start(options: {
	busy?: () => boolean;
	onContinue?: (message: string, items: readonly string[]) => void;
	onRegenerate?: () => void;
	onClose?: (reason: "continue" | "exit") => void;
} = {}): Promise<UatServerHandle> {
	handle = await startUatServer({
		root,
		portStart: takePort(),
		now: () => fixedNow,
		isBusy: options.busy,
		onContinue: options.onContinue,
		onRegenerate: options.onRegenerate,
		onClose: options.onClose,
	});
	return handle;
}

function requestJson(
	server: UatServerHandle,
	path: string,
	body?: unknown,
): Promise<{ status: number; body: any }> {
	const parsed = new URL(server.url);
	const token = parsed.searchParams.get("t") ?? "";
	return new Promise((resolve, reject) => {
		const req = request(
			{
				host: "127.0.0.1",
				port: Number(parsed.port),
				path,
				method: body === undefined ? "GET" : "POST",
				headers: {
					...(body === undefined ? {} : { "content-type": "application/json" }),
					"x-plan-token": token,
				},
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
		if (body !== undefined) req.write(JSON.stringify(body));
		req.end();
	});
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 10));

describe("reject and unreject routes", () => {
	it("stores a note and returns the new state", async () => {
		const server = await start();
		const state = await requestJson(server, "/api/state");
		expect(state.body.counts.sentBack).toBe(0);

		const rejected = await requestJson(server, "/api/reject", { item: "U-1", note: "fix the date" });
		expect(rejected.status).toBe(200);
		expect(rejected.body.state.counts.sentBack).toBe(1);
		expect(rejected.body.state.sentBack[0].rejectNote).toBe("fix the date");
		expect(rejected.body.state.open).toHaveLength(0);
		expect(rejected.body.state.review).toHaveLength(1);

		const reopened = await requestJson(server, "/api/unreject", { item: "U-1" });
		expect(reopened.status).toBe(200);
		expect(reopened.body.state.counts.sentBack).toBe(0);
		expect(reopened.body.state.open).toHaveLength(1);
	});

	it("allows an empty note while typing but rejects an over-long one", async () => {
		const server = await start();
		const empty = await requestJson(server, "/api/reject", { item: "U-1", note: "" });
		expect(empty.status).toBe(200);
		expect(empty.body.state.sentBack[0].rejectNote).toBe("");

		const long = await requestJson(server, "/api/reject", { item: "U-1", note: "x".repeat(2001) });
		expect(long.status).toBe(400);
	});

	it("rejects unknown items and malformed notes", async () => {
		const server = await start();
		expect((await requestJson(server, "/api/reject", { item: "U-nope", note: "x" })).status).toBe(404);
		expect((await requestJson(server, "/api/reject", { item: "U-1", note: 3 })).status).toBe(400);
		expect((await requestJson(server, "/api/unreject", { item: "U-nope" })).status).toBe(404);
	});
});

describe("continue and exit routes", () => {
	it("delivers every rejected note once and then locks the page", async () => {
		const onContinue = vi.fn();
		const onClose = vi.fn();
		const server = await start({ onContinue, onClose });
		await requestJson(server, "/api/reject", { item: "U-1", note: "fix the date" });

		const first = await requestJson(server, "/api/continue", {});
		expect(first.status).toBe(200);
		expect(first.body.rejected).toBe(1);
		expect(onContinue).toHaveBeenCalledTimes(1);
		const [message, items] = onContinue.mock.calls[0] as [string, readonly string[]];
		expect(message).toContain("## UAT feedback — 1 item sent back");
		expect(message).toContain("fix the date");
		expect(items).toEqual(["U-1"]);
		await tick();
		expect(onClose).toHaveBeenCalledWith("continue");

		const second = await requestJson(server, "/api/continue", {});
		expect(second.status).toBe(409);
		expect((await requestJson(server, "/api/reject", { item: "U-1", note: "late" })).status).toBe(409);
	});

	it("refuses to deliver an empty note and leaves the page open", async () => {
		const onContinue = vi.fn();
		const server = await start({ onContinue });
		await requestJson(server, "/api/reject", { item: "U-1", note: "   " });

		const blocked = await requestJson(server, "/api/continue", {});
		expect(blocked.status).toBe(400);
		expect(blocked.body.error).toBe("note required");
		expect(blocked.body.items).toEqual(["U-1"]);
		expect(onContinue).not.toHaveBeenCalled();

		await requestJson(server, "/api/reject", { item: "U-1", note: "now it is a real note" });
		expect((await requestJson(server, "/api/continue", {})).status).toBe(200);
	});

	it("refuses to leave while the agent is running", async () => {
		let busy = true;
		const onContinue = vi.fn();
		const server = await start({ busy: () => busy, onContinue });
		await requestJson(server, "/api/reject", { item: "U-1", note: "fix it" });

		expect((await requestJson(server, "/api/continue", {})).status).toBe(409);
		expect((await requestJson(server, "/api/exit", {})).status).toBe(409);
		expect(onContinue).not.toHaveBeenCalled();

		busy = false;
		expect((await requestJson(server, "/api/continue", {})).status).toBe(200);
	});

	it("exits without sending anything and locks the page", async () => {
		const onContinue = vi.fn();
		const onClose = vi.fn();
		const server = await start({ onContinue, onClose });
		await requestJson(server, "/api/reject", { item: "U-1", note: "fix it" });

		expect((await requestJson(server, "/api/exit", {})).status).toBe(200);
		await tick();
		expect(onContinue).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalledWith("exit");
		expect((await requestJson(server, "/api/exit", {})).status).toBe(409);
	});
});

describe("language and round summary routes", () => {
	it("stores the page language and returns the new state", async () => {
		const server = await start();
		const before = await requestJson(server, "/api/state");
		expect(before.body.lang).toBe("en");
		expect(before.body.round).toMatchObject({ features: [], counts: { features: 0, items: 1 } });

		const changed = await requestJson(server, "/api/lang", { lang: "cn" });
		expect(changed.status).toBe(200);
		expect(changed.body.state.lang).toBe("cn");
		expect((await requestJson(server, "/api/state")).body.lang).toBe("cn");
	});

	it("accepts zh-CN as an alias and refuses anything else", async () => {
		const server = await start();
		expect((await requestJson(server, "/api/lang", { lang: "zh-CN" })).body.state.lang).toBe("cn");
		const french = await requestJson(server, "/api/lang", { lang: "fr" });
		expect(french.status).toBe(400);
		expect(french.body.code).toBe("bad-lang");
		expect((await requestJson(server, "/api/lang", {})).status).toBe(400);
	});

	it("asks for the summary while idle and refuses while the agent runs", async () => {
		let busy = false;
		const onRegenerate = vi.fn();
		const server = await start({ busy: () => busy, onRegenerate });

		const ok = await requestJson(server, "/api/regenerate", {});
		expect(ok.status).toBe(200);
		expect(onRegenerate).toHaveBeenCalledTimes(1);

		busy = true;
		const blocked = await requestJson(server, "/api/regenerate", {});
		expect(blocked.status).toBe(409);
		expect(blocked.body.code).toBe("busy");
		expect(onRegenerate).toHaveBeenCalledTimes(1);
	});

	it("answers no-items when there is nothing to summarize", async () => {
		const emptyRoot = mkdtempSync(join(tmpdir(), "uat-empty-"));
		try {
			handle = await startUatServer({
				root: emptyRoot,
				portStart: takePort(),
				now: () => fixedNow,
			});
			const response = await requestJson(handle, "/api/regenerate", {});
			expect(response.status).toBe(400);
			expect(response.body.code).toBe("no-items");
		} finally {
			rmSync(emptyRoot, { recursive: true, force: true });
		}
	});

	it("gives every page-visible error a stable code", async () => {
		const server = await start();
		await requestJson(server, "/api/reject", { item: "U-1", note: "   " });
		const missing = await requestJson(server, "/api/continue", {});
		expect(missing.body.code).toBe("note-required");
		const unknown = await requestJson(server, "/api/reject", { item: "U-ghost", note: "x" });
		expect(unknown.body.code).toBe("unknown-item");
		const long = await requestJson(server, "/api/reject", { item: "U-1", note: "x".repeat(2001) });
		expect(long.body.code).toBe("note-too-long");
	});
});
