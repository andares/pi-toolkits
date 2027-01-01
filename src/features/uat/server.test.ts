/**
 * UAT server routes — the page's exit and send-back surface.
 *
 * These tests drive the HTTP server directly (the same way the browser page
 * does) with a project root that already has one acceptance item. The index
 * wiring tests live in `index.test.ts`; this file pins the route-level rules:
 * note bounds, the per-item send route, the busy guard and the closing lock.
 */
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appendEvent, ledgerPath, newEventId, readEvents } from "./ledger.js";
import { createRecord, listRecords } from "./records.js";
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
	onSend?: (item: { id: string; rejectNote?: string }) => void;
	onRegenerate?: () => void;
	onChangelogGenerate?: () => void;
	onClose?: (reason: "exit") => void;
	watchMs?: number;
} = {}): Promise<UatServerHandle> {
	handle = await startUatServer({
		root,
		portStart: takePort(),
		now: () => fixedNow,
		watchMs: options.watchMs,
		isBusy: options.busy,
		onSend: options.onSend,
		onRegenerate: options.onRegenerate,
		onChangelogGenerate: options.onChangelogGenerate,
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

describe("send and exit routes", () => {
	it("saves the note, delivers just that item, records send and keeps the page open", async () => {
		const onSend = vi.fn();
		const onClose = vi.fn();
		const server = await start({ onSend, onClose });
		const sent = await requestJson(server, "/api/send", {
			item: "U-1",
			note: "fix the date",
		});
		expect(sent.status).toBe(200);
		expect(onSend).toHaveBeenCalledTimes(1);
		expect(onSend.mock.calls[0][0]).toMatchObject({ id: "U-1", rejectNote: "fix the date" });
		expect(sent.body.state.sentBack[0]).toMatchObject({
			id: "U-1",
			rejectNote: "fix the date",
			deliveredAt: fixedNow.toISOString(),
		});
		expect((await requestJson(server, "/api/state")).status).toBe(200);
		expect(onClose).not.toHaveBeenCalled();
	});

	it("refuses an empty or over-long note without calling onSend", async () => {
		const onSend = vi.fn();
		const server = await start({ onSend });
		const empty = await requestJson(server, "/api/send", { item: "U-1", note: "   " });
		expect(empty.status).toBe(400);
		expect(empty.body.code).toBe("note-required");
		const missing = await requestJson(server, "/api/send", { item: "U-1" });
		expect(missing.status).toBe(400);
		expect(missing.body.code).toBe("bad-request");
		const long = await requestJson(server, "/api/send", {
			item: "U-1",
			note: "x".repeat(2001),
		});
		expect(long.status).toBe(400);
		expect(long.body.code).toBe("note-too-long");
		expect((await requestJson(server, "/api/send", { item: "U-ghost", note: "x" })).status).toBe(404);
		expect(onSend).not.toHaveBeenCalled();
	});

	it("allows a send while the agent is busy, but refuses exit", async () => {
		let busy = true;
		const onSend = vi.fn();
		const server = await start({ busy: () => busy, onSend });
		const sent = await requestJson(server, "/api/send", { item: "U-1", note: "fix it" });
		expect(sent.status).toBe(200);
		expect(onSend).toHaveBeenCalledTimes(1);
		expect((await requestJson(server, "/api/exit", {})).status).toBe(409);

		busy = false;
		expect((await requestJson(server, "/api/exit", {})).status).toBe(200);
	});

	it("keeps the note as a draft and writes no send event when dispatch throws", async () => {
		const onSend = vi.fn(() => {
			throw new Error("no session");
		});
		const server = await start({ onSend });
		const result = await requestJson(server, "/api/send", { item: "U-1", note: "fix it" });
		expect(result.status).toBe(500);
		expect(result.body.code).toBe("could-not-send");
		const state = await requestJson(server, "/api/state");
		expect(state.body.sentBack[0]).toMatchObject({ id: "U-1", rejectNote: "fix it" });
		expect(state.body.sentBack[0].deliveredAt).toBeUndefined();
	});

	it("exits without sending anything and locks the page", async () => {
		const onSend = vi.fn();
		const onClose = vi.fn();
		const server = await start({ onSend, onClose });
		await requestJson(server, "/api/reject", { item: "U-1", note: "fix it" });

		expect((await requestJson(server, "/api/exit", {})).status).toBe(200);
		await tick();
		expect(onSend).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalledWith("exit");
		expect((await requestJson(server, "/api/exit", {})).status).toBe(409);
		expect((await requestJson(server, "/api/send", { item: "U-1", note: "late" })).status).toBe(409);
	});

	it("reports agentBusy in state and pushes a state event when it flips", async () => {
		let busy = false;
		const server = await start({ busy: () => busy, watchMs: 10 });
		const before = await requestJson(server, "/api/state");
		expect(before.body.agentBusy).toBe(false);
		const parsed = new URL(server.url);
		const token = parsed.searchParams.get("t") ?? "";
		let stream = "";
		const sse = request(
			{
				host: "127.0.0.1",
				port: Number(parsed.port),
				path: `/api/events?t=${encodeURIComponent(token)}`,
				method: "GET",
				agent: false,
			},
			(res) => {
				res.setEncoding("utf8");
				res.on("data", (chunk: string) => {
					stream += chunk;
				});
			},
		);
		sse.end();
		try {
			// Four compatibility sandboxes can starve this event loop while the
			// other workers transform imports. Wait for the actual SSE handshake
			// before flipping busy, then allow the watcher a bounded 15 seconds.
			for (let attempt = 0; attempt < 500 && !stream.includes(": connected"); attempt += 1) {
				await tick();
			}
			expect(stream).toContain(": connected");
			busy = true;
			for (let attempt = 0; attempt < 1_500 && !stream.includes("event: state"); attempt += 1) {
				await tick();
			}
			expect(stream).toContain("event: state");
		} finally {
			sse.destroy();
		}
		const after = await requestJson(server, "/api/state");
		expect(after.body.agentBusy).toBe(true);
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
		const missing = await requestJson(server, "/api/send", { item: "U-1", note: "   " });
		expect(missing.body.code).toBe("note-required");
		const unknown = await requestJson(server, "/api/reject", { item: "U-ghost", note: "x" });
		expect(unknown.body.code).toBe("unknown-item");
		const long = await requestJson(server, "/api/reject", { item: "U-1", note: "x".repeat(2001) });
		expect(long.body.code).toBe("note-too-long");
	});
});

describe("changelog routes", () => {
	function reportId(): string {
		return listRecords(root)[0]?.id ?? "";
	}

	function draftEntry(zh = "新增页签", en = "Adds a tab", reports = [reportId()]) {
		return { zh, en, reports };
	}

	it("state carries the changelog block with files, draft and candidate count", async () => {
		const server = await start();
		const state = await requestJson(server, "/api/state");
		expect(state.body.changelog.hasDraft).toBe(false);
		expect(state.body.changelog.draft).toEqual([]);
		expect(state.body.changelog.candidates).toBe(1);
		expect(state.body.changelog.files.main.exists).toBe(false);
		expect(state.body.changelog.files.dev.exists).toBe(false);
		expect(state.body.changelog.files.main.unreleased).toEqual({ exists: false, entries: [] });
		expect(state.body.changelog.files.main.versions).toEqual([]);
	});

	it("asks for a draft while idle, refuses while busy, and reports no-candidates", async () => {
		let busy = false;
		const onChangelogGenerate = vi.fn();
		const server = await start({ busy: () => busy, onChangelogGenerate });

		const ok = await requestJson(server, "/api/changelog/generate", {});
		expect(ok.status).toBe(200);
		expect(onChangelogGenerate).toHaveBeenCalledTimes(1);

		busy = true;
		const blocked = await requestJson(server, "/api/changelog/generate", {});
		expect(blocked.status).toBe(409);
		expect(blocked.body.code).toBe("busy");
		expect(onChangelogGenerate).toHaveBeenCalledTimes(1);

		const emptyRoot = mkdtempSync(join(tmpdir(), "uat-changelog-empty-"));
		try {
			handle = await startUatServer({
				root: emptyRoot,
				portStart: takePort(),
				now: () => fixedNow,
			});
			const none = await requestJson(handle, "/api/changelog/generate", {});
			expect(none.status).toBe(400);
			expect(none.body.code).toBe("no-candidates");
		} finally {
			rmSync(emptyRoot, { recursive: true, force: true });
		}
	});

	it("answers could-not-send when the dispatch throws", async () => {
		const server = await start({
			onChangelogGenerate: () => {
				throw new Error("boom");
			},
		});
		const response = await requestJson(server, "/api/changelog/generate", {});
		expect(response.status).toBe(500);
		expect(response.body.code).toBe("could-not-send");
	});

	it("writes selected draft entries into ## Unreleased and records the write", async () => {
		writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n\n## Unreleased\n", "utf8");
		const entry = draftEntry();
		appendEvent(ledgerPath(root), {
			v: 1,
			id: "e-draft-1",
			ts: fixedNow.toISOString(),
			type: "changelog",
			entries: [entry],
		});
		const server = await start();
		const before = await requestJson(server, "/api/state");
		expect(before.body.changelog.draft).toHaveLength(1);
		expect(before.body.changelog.files.main.unreleased.exists).toBe(true);

		const written = await requestJson(server, "/api/changelog/write", {
			target: "unreleased",
			entries: [entry],
		});
		expect(written.status).toBe(200);
		expect(written.body.state.changelog.draft).toEqual([]);
		expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toBe(
			"# Changelog\n\n## Unreleased\n\n- 新增页签\n  - Adds a tab\n",
		);
		const events = readEvents(ledgerPath(root)).events;
		const write = events.find((event) => event.type === "changelog-write");
		expect(write).toMatchObject({
			target: "unreleased",
			file: "CHANGELOG.md",
			entries: [entry],
		});
	});

	it("prefers CHANGELOG.dev.md for Unreleased when it exists", async () => {
		writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n\n## Unreleased\n", "utf8");
		writeFileSync(join(root, "CHANGELOG.dev.md"), "# 开发期条目\n", "utf8");
		const entry = draftEntry();
		appendEvent(ledgerPath(root), {
			v: 1,
			id: "e-draft-dev",
			ts: fixedNow.toISOString(),
			type: "changelog",
			entries: [entry],
		});
		const server = await start();
		const written = await requestJson(server, "/api/changelog/write", {
			target: "unreleased",
			entries: [entry],
		});
		expect(written.status).toBe(200);
		expect(readFileSync(join(root, "CHANGELOG.dev.md"), "utf8")).toBe(
			"# 开发期条目\n\n- 新增页签\n  - Adds a tab\n",
		);
		// CHANGELOG.md did not receive the entry.
		expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toBe(
			"# Changelog\n\n## Unreleased\n",
		);
	});

	it("appends a version-target write into the matching version section", async () => {
		writeFileSync(
			join(root, "CHANGELOG.md"),
			"# Changelog\n\n## 1.0.0 — 2026-12-01\n\n- old line\n",
			"utf8",
		);
		const entry = draftEntry();
		appendEvent(ledgerPath(root), {
			v: 1,
			id: "e-draft-version",
			ts: fixedNow.toISOString(),
			type: "changelog",
			entries: [entry],
		});
		const server = await start();
		const written = await requestJson(server, "/api/changelog/write", {
			target: "version",
			version: "1.0.0",
			entries: [entry],
		});
		expect(written.status).toBe(200);
		expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toBe(
			"# Changelog\n\n## 1.0.0 — 2026-12-01\n\n- old line\n- 新增页签\n  - Adds a tab\n",
		);
	});

	it("refuses empty, stale, missing-file and unknown-version writes with stable codes", async () => {
		const server = await start();
		const empty = await requestJson(server, "/api/changelog/write", {
			target: "unreleased",
			entries: [],
		});
		expect(empty.status).toBe(400);
		expect(empty.body.code).toBe("nothing-selected");

		const entry = draftEntry();
		const stale = await requestJson(server, "/api/changelog/write", {
			target: "unreleased",
			entries: [entry],
		});
		expect(stale.status).toBe(409);
		expect(stale.body.code).toBe("stale-draft");

		appendEvent(ledgerPath(root), {
			v: 1,
			id: "e-draft-missing",
			ts: fixedNow.toISOString(),
			type: "changelog",
			entries: [entry],
		});
		const noFile = await requestJson(server, "/api/changelog/write", {
			target: "unreleased",
			entries: [entry],
		});
		expect(noFile.status).toBe(409);
		expect(noFile.body.code).toBe("no-changelog");

		writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n\n## 1.0.0\n", "utf8");
		const noVersion = await requestJson(server, "/api/changelog/write", {
			target: "version",
			version: "9.9.9",
			entries: [entry],
		});
		expect(noVersion.status).toBe(409);
		expect(noVersion.body.code).toBe("unknown-version");

		const badTarget = await requestJson(server, "/api/changelog/write", {
			target: "somewhere",
			entries: [entry],
		});
		expect(badTarget.status).toBe(400);
		expect(badTarget.body.code).toBe("bad-request");

		// None of the failures wrote a write event or changed the draft.
		const events = readEvents(ledgerPath(root)).events;
		expect(events.filter((event) => event.type === "changelog-write")).toHaveLength(0);
		const state = await requestJson(server, "/api/state");
		expect(state.body.changelog.draft).toHaveLength(1);
	});

	it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
		"returns write-failed without recording when the target file cannot be written",
		async () => {
			const file = join(root, "CHANGELOG.md");
			const original = "# Changelog\n\n## Unreleased\n";
			writeFileSync(file, original, "utf8");
			const entry = draftEntry();
			appendEvent(ledgerPath(root), {
				v: 1,
				id: "e-draft-readonly",
				ts: fixedNow.toISOString(),
				type: "changelog",
				entries: [entry],
			});
			chmodSync(file, 0o444);
			try {
				const server = await start();
				const response = await requestJson(server, "/api/changelog/write", {
					target: "unreleased",
					entries: [entry],
				});
				expect(response.status).toBe(500);
				expect(response.body.code).toBe("write-failed");
				expect(readFileSync(file, "utf8")).toBe(original);
				expect(
					readEvents(ledgerPath(root)).events.filter(
						(event) => event.type === "changelog-write",
					),
				).toHaveLength(0);
			} finally {
				chmodSync(file, 0o600);
			}
		},
	);
});
