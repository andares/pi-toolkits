import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseBlocks } from "../review-page/blocks.js";
import { renderBlockHtml } from "../review-page/render.js";
import { buildSpecState, normalizeAnnotations, startSpecServer, type SpecServerHandle } from "./server.js";
import { appendSpecVersion, createSpecSession, type SpecSession } from "./store.js";
import type { ModelPickerPayload } from "../../lib/web-model-picker.js";

/**
 * Distinct port per server, never reused inside this file.
 *
 * The HTTP clients keep connections alive, and those pools are keyed by port:
 * handing a new test a port whose previous server has just closed gives its
 * first request a dead socket ("socket hang up"). A counter is also immune to
 * the birthday collisions a narrow random range produces once the whole suite
 * runs under the 4-way compatibility matrix.
 */
let nextPort = 42_001;
function takePort(): number {
	nextPort += 3;
	return nextPort;
}

let agentDir: string;

beforeAll(() => {
	agentDir = mkdtempSync(join(tmpdir(), "pi-plan-server-"));
});

afterAll(() => {
	rmSync(agentDir, { recursive: true, force: true });
});

const PICKER: ModelPickerPayload = {
	selected: { provider: "p1", id: "m1", key: "p1/m1" },
	favorites: [{ provider: "p2", id: "m2", key: "p2/m2" }],
	models: [
		{ provider: "p1", id: "m1", key: "p1/m1" },
		{ provider: "p3", id: "m3", key: "p3/m3" },
	],
};

function makeSession(text = "## Spec\n\nfirst step"): SpecSession {
	return createSpecSession({
		agentDir,
		slug: `srv-${Math.random().toString(36).slice(2, 8)}`,
		text,
		source: "specs/x.md",
	});
}

async function serve(
	session: SpecSession,
	overrides: Partial<Parameters<typeof startSpecServer>[0]> = {},
): Promise<SpecServerHandle> {
	return startSpecServer({
		session,
		assetsDir: join(agentDir, "no-assets"),
		render: renderBlockHtml,
		portStart: takePort(),
		portAttempts: 20,
		bindHost: "127.0.0.1",
		urlHost: "127.0.0.1",
		closeDelayMs: 0,
		...overrides,
	});
}

interface CallOptions {
	port: number;
	path: string;
	method?: string;
	token?: string;
	headers?: Record<string, string>;
	body?: unknown;
}

interface CallResult {
	status: number;
	text: string;
	json: () => unknown;
}

/** Talk to the review server the way the page does (plain node:http, no client lib). */
async function call(options: CallOptions): Promise<CallResult> {
	return new Promise((resolve, reject) => {
		const req = request(
			{
				host: "127.0.0.1",
				port: options.port,
				method: options.method ?? "GET",
				path: options.path,
				headers: {
					...(options.token ? { "x-plan-token": options.token } : {}),
					...(options.body !== undefined ? { "content-type": "application/json" } : {}),
					...options.headers,
				},
				// A fresh socket per call: a pooled keep-alive socket outlives the
				// server it was opened to (these tests close servers mid-file), and
				// the next request then dies with ECONNRESET instead of returning the
				// status the test is about.
				agent: false,
			},
			(res) => {
				const chunks: Buffer[] = [];
				res.on("data", (chunk: Buffer) => chunks.push(chunk));
				res.on("end", () => {
					const text = Buffer.concat(chunks).toString("utf8");
					resolve({ status: res.statusCode ?? 0, text, json: () => JSON.parse(text) as unknown });
				});
			},
		);
		req.on("error", reject);
		if (options.body !== undefined) req.write(JSON.stringify(options.body));
		req.end();
	});
}

/** Collect SSE chunks until a marker shows up (or the test times out). */
function openStream(port: number, path: string): {
	until: (marker: string) => Promise<string>;
	close: () => void;
} {
	const chunks: Buffer[] = [];
	let notify: (() => void) | undefined;
	const req = request({ host: "127.0.0.1", port, path }, (res) => {
		res.on("data", (chunk: Buffer) => {
			chunks.push(chunk);
			notify?.();
		});
	});
	req.end();
	return {
		async until(marker: string): Promise<string> {
			for (;;) {
				const text = Buffer.concat(chunks).toString("utf8");
				if (text.includes(marker)) return text;
				await new Promise<void>((resolve) => {
					notify = resolve;
				});
				notify = undefined;
			}
		},
		close: () => req.destroy(),
	};
}

describe("buildSpecState", () => {
	it("shows no badges for the first revision", () => {
		const session = makeSession("## Spec\n\none\n\ntwo");
		const state = buildSpecState(session);
		expect(state.items.map((item) => item.status)).toEqual(["unchanged", "unchanged", "unchanged"]);
		expect(state.totalVersions).toBe(1);
	});

	it("declares spec mode and ships an outline over the viewed revision", () => {
		const session = makeSession("# Top\n\nintro\n\n## Section\n\nbody");
		const state = buildSpecState(session);
		expect(state.mode).toBe("spec");
		expect(state.headings.map((heading) => [heading.level, heading.text])).toEqual([
			[1, "Top"],
			[2, "Section"],
		]);
		// Anchors point at blocks the page actually renders.
		for (const heading of state.headings) {
			expect(state.items.some((item) => item.id === heading.blockId)).toBe(true);
		}
	});

	it("carries the diff statuses and the previous-block ids for a later revision", () => {
		const session = makeSession("## Spec\n\nwrite the block parser before the server\n\nsecond step");
		const first = session.versions[0];
		appendSpecVersion(session, {
			text: "## Spec\n\nwrite the block parser before the HTTP server\n\nsecond step\n\nthird step",
		});
		const state = buildSpecState(session);
		expect(state.version).toBe(2);
		expect(state.items.map((item) => item.status)).toEqual([
			"unchanged",
			"modified",
			"unchanged",
			"added",
		]);
		expect(state.items[1].prevId).toBe(first.blocks[1].id);
		expect(state.history.map((entry) => entry.n)).toEqual([2, 1]);
	});

	it("refuses an unknown revision", () => {
		const session = makeSession();
		expect(() => buildSpecState(session, 9)).toThrow(/no spec revision 9/);
	});
});

describe("normalizeAnnotations", () => {
	it("keeps well-formed annotations and drops the rest", () => {
		const normalized = normalizeAnnotations({
			global: [
				{ verdict: "change", comment: "fix scope" },
				{ verdict: "unknown", comment: "nope" },
				{ verdict: "suggest", comment: "   " },
			],
			blocks: [
				{ blockId: "abc#0", annotations: [{ verdict: "question", comment: "why?" }] },
				{ blockId: "", annotations: [{ verdict: "change", comment: "orphan" }] },
				{ blockId: "def#0", annotations: [] },
			],
		});
		expect(normalized.global).toEqual([{ verdict: "change", comment: "fix scope" }]);
		expect(normalized.blocks).toEqual([
			{ blockId: "abc#0", annotations: [{ verdict: "question", comment: "why?" }] },
		]);
	});

	it("treats a missing body as no annotations", () => {
		expect(normalizeAnnotations(undefined)).toEqual({ global: [], blocks: [] });
	});
});

describe("startSpecServer", () => {
	it("serves the fallback page and refuses a missing token", async () => {
		const session = makeSession();
		const server = await serve(session);
		try {
			expect((await call({ port: server.port, path: "/" })).status).toBe(401);

			const page = await call({ port: server.port, path: `/?t=${server.token}` });
			expect(page.status).toBe(200);
			expect(page.text).toContain("The review UI is not built");

			expect((await call({ port: server.port, path: "/api/state" })).status).toBe(401);
		} finally {
			await server.close();
		}
	});

	it("serves state with rendered block html", async () => {
		const session = makeSession("## Spec\n\nuse **bold** here");
		const server = await serve(session);
		try {
			const response = await call({ port: server.port, path: `/api/state?t=${server.token}` });
			expect(response.status).toBe(200);
			const state = response.json() as { items: Array<{ html: string }> };
			expect(state.items[0].html).toBe("<h2>Spec</h2>");
			expect(state.items[1].html).toContain("<strong>bold</strong>");
		} finally {
			await server.close();
		}
	});

	it("persists annotations posted by the page", async () => {
		const session = makeSession();
		const server = await serve(session);
		try {
			const response = await call({
				port: server.port,
				path: "/api/annotate",
				method: "POST",
				token: server.token,
				body: {
					version: 1,
					annotations: { global: [{ verdict: "change", comment: "tighten it" }], blocks: [] },
				},
			});
			expect(response.status).toBe(200);
			expect(session.versions[0].annotations.global[0].comment).toBe("tighten it");
		} finally {
			await server.close();
		}
	});

	it("refuses to annotate an older revision", async () => {
		const session = makeSession("one");
		appendSpecVersion(session, { text: "two" });
		const server = await serve(session);
		try {
			const response = await call({
				port: server.port,
				path: "/api/annotate",
				method: "POST",
				token: server.token,
				body: {
					version: 1,
					annotations: { global: [{ verdict: "change", comment: "too late" }], blocks: [] },
				},
			});
			expect(response.status).toBe(409);
			expect(session.versions[0].annotations.global).toEqual([]);
		} finally {
			await server.close();
		}
	});

	it("records the decision, notifies the caller and closes the port", async () => {
		const session = makeSession();
		const onDecision = vi.fn();
		const server = await serve(session, { onDecision });
		const response = await call({
			port: server.port,
			path: "/api/decide",
			method: "POST",
			token: server.token,
			body: { action: "approve" },
		});
		expect(response.status).toBe(200);
		expect(response.json()).toEqual({ ok: true, action: "approve", version: 1 });
		await vi.waitFor(() => expect(onDecision).toHaveBeenCalledWith({ action: "approve", version: 1 }));
		expect(session.versions[0].decision?.action).toBe("approve");
		await vi.waitFor(async () => {
			await expect(call({ port: server.port, path: "/api/state" })).rejects.toThrow();
		});
	});

	it("accepts only the first decision", async () => {
		const session = makeSession();
		const onDecision = vi.fn();
		// Long enough that the second decision lands before the port closes (50ms
		// is a race once four sandboxes share the machine), short enough that the
		// delayed onDecision still arrives inside the waitFor below.
		const server = await serve(session, { onDecision, closeDelayMs: 1_000 });
		const first = await call({
			port: server.port,
			path: "/api/decide",
			method: "POST",
			token: server.token,
			body: { action: "deny" },
		});
		const second = await call({
			port: server.port,
			path: "/api/decide",
			method: "POST",
			token: server.token,
			body: { action: "approve" },
		});
		expect(first.status).toBe(200);
		expect(second.status).toBe(409);
		// onDecision is delivered on the close timer, not on the request.
		await vi.waitFor(() => expect(onDecision).toHaveBeenCalledTimes(1), { timeout: 5_000 });
		expect(session.versions[0].decision?.action).toBe("deny");
	});

	it("rejects a decision that is neither approve nor deny", async () => {
		const session = makeSession();
		const server = await serve(session);
		try {
			const response = await call({
				port: server.port,
				path: "/api/decide",
				method: "POST",
				token: server.token,
				body: { action: "maybe" },
			});
			expect(response.status).toBe(400);
		} finally {
			await server.close();
		}
	});

	it("refuses a foreign Host header and a cross-origin write", async () => {
		const session = makeSession();
		const server = await serve(session);
		try {
			const badHost = await call({
				port: server.port,
				path: `/api/state?t=${server.token}`,
				headers: { Host: "evil.example:80" },
			});
			expect(badHost.status).toBe(400);

			const crossOrigin = await call({
				port: server.port,
				path: "/api/annotate",
				method: "POST",
				token: server.token,
				headers: { origin: "http://evil.example", "sec-fetch-site": "cross-site" },
				body: { annotations: { global: [], blocks: [] } },
			});
			expect(crossOrigin.status).toBe(403);

			// No port in Origin means :80, not this server's port.
			const defaultPortOrigin = await call({
				port: server.port,
				path: "/api/annotate",
				method: "POST",
				token: server.token,
				headers: { origin: "http://127.0.0.1", "sec-fetch-site": "cross-site" },
				body: { annotations: { global: [], blocks: [] } },
			});
			expect(defaultPortOrigin.status).toBe(403);

			const crossSiteWithoutOrigin = await call({
				port: server.port,
				path: "/api/annotate",
				method: "POST",
				token: server.token,
				headers: { "sec-fetch-site": "cross-site" },
				body: { annotations: { global: [], blocks: [] } },
			});
			expect(crossSiteWithoutOrigin.status).toBe(403);
		} finally {
			await server.close();
		}
	});

	it("exposes the model picker, persists a choice in memory and broadcasts it", async () => {
		const session = makeSession();
		const server = await serve(session, { modelPicker: PICKER });
		const stream = openStream(server.port, `/api/events?t=${server.token}`);
		try {
			const initial = (await call({ port: server.port, path: `/api/state?t=${server.token}` })).json() as {
				modelPicker?: ModelPickerPayload;
			};
			expect(initial.modelPicker).toEqual(PICKER);
			expect(await stream.until(": connected")).toContain(": connected");
			const response = await call({
				port: server.port,
				path: "/api/model",
				method: "POST",
				token: server.token,
				body: { key: "p2/m2" },
			});
			expect(response.status).toBe(200);
			expect(response.json()).toEqual({ ok: true, selected: PICKER.favorites[0] });
			const after = (await call({ port: server.port, path: `/api/state?t=${server.token}` })).json() as {
				modelPicker?: ModelPickerPayload;
			};
			expect(after.modelPicker?.selected).toEqual(PICKER.favorites[0]);
			expect(await stream.until("event: model")).toContain('"key":"p2/m2"');

			const bad = await call({
				port: server.port,
				path: "/api/model",
				method: "POST",
				token: server.token,
				body: { key: "missing/x" },
			});
			expect(bad.status).toBe(400);
		} finally {
			stream.close();
			await server.close();
		}
	});

	it("passes the selected model to the decision and refuses selection after it", async () => {
		const session = makeSession();
		const onDecision = vi.fn();
		const server = await serve(session, { modelPicker: PICKER, onDecision, closeDelayMs: 400 });
		expect((await call({
			port: server.port,
			path: "/api/model",
			method: "POST",
			token: server.token,
			body: { key: "p3/m3" },
		})).status).toBe(200);
		const decision = await call({
			port: server.port,
			path: "/api/decide",
			method: "POST",
			token: server.token,
			body: { action: "deny" },
		});
		expect(decision.status).toBe(200);
		// Still inside the close delay: closing is already true, so the selection
		// route must answer 409 before the socket goes away.
		const late = await call({
			port: server.port,
			path: "/api/model",
			method: "POST",
			token: server.token,
			body: { key: "p1/m1" },
		});
		expect(late.status).toBe(409);
		await vi.waitFor(() => expect(onDecision).toHaveBeenCalledWith({ action: "deny", version: 1, model: "p3/m3" }));
		await vi.waitFor(async () => {
			await expect(call({ port: server.port, path: "/api/state" })).rejects.toThrow();
		});
	});

	it("keeps the decision payload unchanged when no model picker is provided", async () => {
		const session = makeSession();
		const onDecision = vi.fn();
		const server = await serve(session, { onDecision, closeDelayMs: 10 });
		try {
			const response = await call({
				port: server.port,
				path: "/api/decide",
				method: "POST",
				token: server.token,
				body: { action: "deny" },
			});
			expect(response.status).toBe(200);
			await vi.waitFor(() => expect(onDecision).toHaveBeenCalledWith({ action: "deny", version: 1 }));
		} finally {
			await server.close();
		}
	});

	it("streams revisions over SSE", async () => {
		const session = makeSession("one");
		const server = await serve(session);
		const stream = openStream(server.port, `/api/events?t=${server.token}`);
		try {
			expect(await stream.until(": connected")).toContain(": connected");
			appendSpecVersion(session, { text: "two" });
			expect(parseBlocks("two")).toHaveLength(1);
			server.broadcast("revision", { version: 2 });
			expect(await stream.until("event: revision")).toContain('"version":2');
		} finally {
			stream.close();
			await server.close();
		}
	});
});

describe("review server lifecycle", () => {
	it("walks to the next free port so two reviews can be open at once", async () => {
		const portStart = takePort();
		const first = await serve(makeSession("# first"), { portStart });
		const second = await serve(makeSession("# second"), { portStart });
		try {
			// The pool is 20 ports walked upward: the second review must not
			// silently take the first one's address.
			expect(second.port).toBeGreaterThan(first.port);
			expect(second.url).not.toBe(first.url);
			expect(second.token).not.toBe(first.token);
			expect(first.active()).toBe(true);
			expect(second.active()).toBe(true);
		} finally {
			await first.close();
			await second.close();
		}
		expect(first.active()).toBe(false);
		expect(second.active()).toBe(false);
	});

	it("reports the handle dead as soon as a decision is accepted", async () => {
		const session = makeSession();
		const server = await serve(session, { closeDelayMs: 20 });
		expect(server.active()).toBe(true);
		const response = await call({
			port: server.port,
			path: "/api/decide",
			method: "POST",
			token: server.token,
			body: { action: "deny" },
		});
		expect(response.status).toBe(200);
		// The extension keys "broadcast a revision" vs "start a new window" off
		// this flag, so it must flip before the socket is actually gone.
		expect(server.active()).toBe(false);
		await vi.waitFor(async () => {
			await expect(call({ port: server.port, path: "/api/state" })).rejects.toThrow();
		});
	});

	it("closes manually without recording a decision or notifying the agent", async () => {
		const session = makeSession();
		const onDecision = vi.fn();
		const server = await serve(session, { onDecision });
		const response = await call({
			port: server.port,
			path: "/api/close",
			method: "POST",
			token: server.token,
		});
		expect(response.status).toBe(200);
		expect(response.json()).toEqual({ ok: true });
		expect(server.active()).toBe(false);
		expect(session.versions[0].decision).toBeUndefined();
		expect(onDecision).not.toHaveBeenCalled();
		await vi.waitFor(async () => {
			await expect(call({ port: server.port, path: "/api/state" })).rejects.toThrow();
		});
	});

	it("closes idempotently", async () => {
		const server = await serve(makeSession());
		await server.close();
		await server.close();
		expect(server.active()).toBe(false);
	});
});
