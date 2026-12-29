/**
 * ask-spec wiring: command, tool, gate, prompt, decision round-trip.
 *
 * The server is real here (it is the only way to prove the non-blocking submit
 * actually resolves into a message), the browser opener and the permission
 * control are fakes.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExtensionAPI, ExtensionContext, InputEvent, InputEventResult, ToolCallEvent } from "@earendil-works/pi-coding-agent";
import type { GateHub, GateVerdict } from "../../lib/gates.js";
import { setPermissionControl, type PermissionControl } from "../../lib/permission-control.js";
import { setAskControl } from "../../lib/ask-control.js";
import { getSpecControl, setSpecControl } from "../../lib/spec-control.js";
import { LEGACY_SPEC_PHASE_TOOL, UAT_PHASE_TOOL } from "../../lib/phases.js";
import { registerSpec, SPEC_COMMAND, SPEC_SUBMIT_TOOL } from "./index.js";
import { createSpecSession } from "./store.js";
import { FavoritesStore, setSharedFavoritesStore } from "../favorites/store.js";

/**
 * Distinct port per server, never reused inside this file.
 *
 * The HTTP clients keep connections alive, and those pools are keyed by port:
 * handing a new test a port whose previous server has just closed gives its
 * first request a dead socket ("socket hang up"). A counter is also immune to
 * the birthday collisions a narrow random range produces once the whole suite
 * runs under the 4-way compatibility matrix.
 */
let nextPort = 46_001;
function takePort(): number {
	nextPort += 3;
	return nextPort;
}

let agentDir: string;
let workDir: string;

beforeEach(() => {
	agentDir = mkdtempSync(join(tmpdir(), "plan-agent-"));
	workDir = mkdtempSync(join(tmpdir(), "plan-work-"));
	setSharedFavoritesStore(new FavoritesStore(join(agentDir, "favorites.json")));
});

afterEach(() => {
	setPermissionControl(undefined);
	setAskControl(undefined);
	setSpecControl(undefined);
	rmSync(agentDir, { recursive: true, force: true });
	rmSync(workDir, { recursive: true, force: true });
});

/** Write a file inside the temp work dir, creating its parents. */
function writeSpec(relativePath: string, text: string): void {
	const path = join(workDir, relativePath);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}

/** An input event, the way the host hands a typed message to extensions. */
function briefEvent(text: string, source: "interactive" | "rpc" | "extension" = "interactive"): InputEvent {
	return { type: "input", text, source };
}

interface Harness {
	pi: ExtensionAPI;
	commands: Map<string, { description: string; handler: (args: string, ctx: ExtensionContext) => Promise<void> }>;
	tools: Map<string, { name: string; execute: (id: string, params: { path?: string }) => Promise<{ content: Array<{ text: string }>; details: unknown }> }>;
	handlers: Record<string, Array<(event: { systemPrompt: string }, ctx?: ExtensionContext) => { systemPrompt?: string } | undefined>>;
	inputs: Array<(event: InputEvent, ctx: ExtensionContext) => InputEventResult | undefined>;
	gates: Array<{ name: string; order?: number; evaluate: (event: ToolCallEvent) => GateVerdict | undefined }>;
	sendUserMessage: ReturnType<typeof vi.fn>;
	setModel: ReturnType<typeof vi.fn>;
	activeTools: () => string[];
	openBrowser: ReturnType<typeof vi.fn>;
	notify: ReturnType<typeof vi.fn>;
	select: ReturnType<typeof vi.fn>;
	ctx: ExtensionContext;
	control: { enableDefaults: ReturnType<typeof vi.fn>; restore: ReturnType<typeof vi.fn>; disable: ReturnType<typeof vi.fn>; snapshot: ReturnType<typeof vi.fn> };
}

function harness(): Harness {
	const commands = new Map<string, { description: string; handler: (args: string, ctx: ExtensionContext) => Promise<void> }>();
	const tools = new Map<string, { name: string; execute: (id: string, params: { path?: string }) => Promise<{ content: Array<{ text: string }>; details: unknown }> }>();
	const gates: Harness["gates"] = [];
	const handlers: Harness["handlers"] = {};
	const inputs: Harness["inputs"] = [];
	let activeTools = ["read", "grep", "bash", "write", "edit"];
	const sendUserMessage = vi.fn();
	const setModel = vi.fn(async () => true);
	const MODELS = [
		{ provider: "test", id: "model", name: "Test Model" },
		{ provider: "other", id: "alt-model", name: "Alt Model" },
	];
	const pi = {
		registerCommand: (name: string, def: never) => commands.set(name, def),
		registerTool: (def: { name: string } & { execute: unknown }) => {
			tools.set(def.name, def as never);
		},
		on: (type: string, handler: (event: { systemPrompt: string }, ctx?: ExtensionContext) => { systemPrompt?: string } | undefined) => {
			if (type === "input") {
				inputs.push(handler as unknown as Harness["inputs"][number]);
				return;
			}
			handlers[type] = [...(handlers[type] ?? []), handler];
		},
		getActiveTools: () => activeTools,
		getCommands: () => [
			{ name: "ask-spec", source: "extension" },
			{ name: "ask-perm", source: "extension" },
		],
		getAllTools: () => [
			{ name: "read" },
			{ name: "bash" },
			{ name: "write" },
			{ name: "edit" },
			{ name: "ask_user_question" },
			// Registered does not mean callable: this tool is deliberately absent
			// from the active set, and approval must not recommend it.
			{ name: "record_change" },
		],
		setActiveTools: (names: string[]) => {
			activeTools = names;
		},
		setModel,
		sendUserMessage,
	} as unknown as ExtensionAPI;
	const notify = vi.fn();
	const select = vi.fn(async (_title: string, labels: string[]) => labels[0]);
	const ctx = {
		cwd: workDir,
		hasUI: true,
		isIdle: () => true,
		model: MODELS[0],
		modelRegistry: {
			getAvailable: () => MODELS,
			find: (provider: string, id: string) =>
				MODELS.find((model) => model.provider === provider && model.id === id),
		},
		ui: { notify, select },
	} as unknown as ExtensionContext;
	const openBrowser = vi.fn();
	const control = {
		snapshot: vi.fn(() => ({ enabled: false, modes: { inRead: "allow", inWrite: "allow", outRead: "allow", outWrite: "ask" } })),
		enableDefaults: vi.fn(),
		restore: vi.fn(),
		disable: vi.fn(),
	};
	setPermissionControl(control as unknown as PermissionControl);
	registerSpec(pi, { register: (def: never) => gates.push(def as never) } as unknown as GateHub, {
		agentDir,
		openBrowser,
		portStart: takePort(),
		closeDelayMs: 25,
	});
	return { pi, commands, tools, gates, handlers, inputs, sendUserMessage, setModel, activeTools: () => activeTools, openBrowser, notify, select, ctx, control };
}

/** Talk to the review server the way the page does. */
async function postJson(url: string, path: string, body: unknown): Promise<number> {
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
				agent: false,
			},
			(res) => {
				res.resume();
				resolve(res.statusCode ?? 0);
			},
		);
		req.on("error", reject);
		req.write(JSON.stringify(body));
		req.end();
	});
}

async function decide(url: string, action: "approve" | "deny"): Promise<number> {
	const parsed = new URL(url);
	const token = parsed.searchParams.get("t") ?? "";
	return new Promise((resolve, reject) => {
		const req = request(
			{
				host: "127.0.0.1",
				port: Number(parsed.port),
				path: "/api/decide",
				method: "POST",
				headers: { "content-type": "application/json", "x-plan-token": token },
				agent: false,
			},
			(res) => {
				res.resume();
				resolve(res.statusCode ?? 0);
			},
		);
		req.on("error", reject);
		req.write(JSON.stringify({ action }));
		req.end();
	});
}

/** Read `/api/state` the way the page does. */
async function reviewState(url: string): Promise<{
	totalVersions: number;
	version: number;
	history: Array<{ n: number }>;
}> {
	const parsed = new URL(url);
	const token = parsed.searchParams.get("t") ?? "";
	return new Promise((resolve, reject) => {
		const req = request(
			{
				host: "127.0.0.1",
				port: Number(parsed.port),
				path: "/api/state",
				method: "GET",
				headers: { "x-plan-token": token },
				agent: false,
			},
			(res) => {
				const chunks: Buffer[] = [];
				res.on("data", (chunk: Buffer) => chunks.push(chunk));
				res.on("end", () => {
					if (res.statusCode !== 200) {
						reject(new Error(`state HTTP ${res.statusCode}`));
						return;
					}
					resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as never);
				});
			},
		);
		req.on("error", reject);
		req.end();
	});
}

/** Enter spec mode, submit the temp spec file and return its review URL. */
async function openReview(h: Harness): Promise<string> {
	await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
	writeSpec("specs/topic.md", "# SPEC: topic\n\nfirst step");
	await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
	return h.openBrowser.mock.calls[0]?.[0] as string;
}

/** Resolve once nothing accepts connections on that URL's port any more. */
async function waitUntilClosed(url: string): Promise<void> {
	const port = Number(new URL(url).port);
	for (let attempt = 0; attempt < 100; attempt += 1) {
		const up = await new Promise<boolean>((resolve) => {
			const req = request({ host: "127.0.0.1", port, path: "/", method: "GET" }, () => resolve(true));
			req.on("error", () => resolve(false));
			req.end();
		});
		if (!up) return;
		await new Promise((done) => setTimeout(done, 20));
	}
	throw new Error(`server on port ${port} never closed`);
}

describe("spec control for ask-talk", () => {
	it("enters spec review from a talk brief and names the file from the title", () => {
		const h = harness();
		const control = getSpecControl();
		expect(control).toBeDefined();
		expect(control!.isActive()).toBe(false);

		const result = control!.enterFromTalk(h.ctx, "## Notes on your last reply\n\n- fix it", "Renew the watcher");
		expect(result.status).toBe("entered");
		if (result.status === "entered") {
			expect(result.kickoff).toContain("Target file: `specs/renew-the-watcher.md`");
			expect(result.kickoff).toContain("- fix it");
		}
		expect(h.control.enableDefaults).toHaveBeenCalledWith(h.ctx);
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("specs/renew-the-watcher.md"), "info");
		expect(control!.isActive()).toBe(true);

		// A second Continue while the review is active leaves the phase alone.
		const again = control!.enterFromTalk(h.ctx, "other brief", "Other title");
		expect(again).toEqual({ status: "already" });
	});

	it("blocks a busy agent or an open UAT page without changing state", () => {
		const h = harness();
		const control = getSpecControl()!;
		(h.ctx as unknown as { isIdle: () => boolean }).isIdle = () => false;
		const busy = control.enterFromTalk(h.ctx, "brief", "Title");
		expect(busy.status).toBe("blocked");
		if (busy.status === "blocked") expect(busy.reason).toContain("still running");
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);

		(h.ctx as unknown as { isIdle: () => boolean }).isIdle = () => true;
		h.pi.setActiveTools([...h.activeTools(), UAT_PHASE_TOOL]);
		const uat = control.enterFromTalk(h.ctx, "brief", "Title");
		expect(uat.status).toBe("blocked");
		if (uat.status === "blocked") expect(uat.reason).toContain("ask-uat");
		expect(control.isActive()).toBe(false);
	});

	it("leaves ask mode before entering and falls back to the brief for the file name", () => {
		const h = harness();
		const exit = vi.fn();
		setAskControl({ isActive: () => true, exit });
		const control = getSpecControl()!;
		const result = control.enterFromTalk(h.ctx, "## Add a queue\n\ndetail");
		expect(result.status).toBe("entered");
		if (result.status === "entered") {
			expect(result.kickoff).toContain("Target file: `specs/add-a-queue.md`");
		}
		expect(exit).toHaveBeenCalledWith(h.ctx);
	});
});

describe("ask-spec command", () => {
	it("enters spec mode: permission on, submit tool active, kickoff sent", async () => {
		const h = harness();
		const command = h.commands.get(SPEC_COMMAND);
		expect(command).toBeDefined();
		await command!.handler("ask-spec work", h.ctx);

		expect(h.control.enableDefaults).toHaveBeenCalledWith(h.ctx);
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
		expect(h.sendUserMessage).toHaveBeenCalledWith(expect.stringContaining("Task: ask-spec work"));
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("specs/ask-spec-work.md"), "info");
	});

	it("registers only /ask-spec — the /ask-plan alias is gone", () => {
		const h = harness();
		expect(h.commands.get(SPEC_COMMAND)).toBeDefined();
		expect(h.commands.has("ask-plan")).toBe(false);
	});

	it("arms the phase instead of starting it without a topic", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("", h.ctx);
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("armed"), "info");
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
	});

	it("leaves spec mode when the bare command is run again", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("topic", h.ctx);
		h.notify.mockClear();

		await handler("", h.ctx);
		expect(h.control.restore).toHaveBeenCalled();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("spec mode off"), "info");
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);

		// The next bare invocation arms a new review; its brief arrives as a message.
		await handler("", h.ctx);
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		const submitted = h.inputs[0]!(briefEvent("write the spec"), h.ctx);
		expect(submitted).toMatchObject({ action: "transform" });
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
		expect(h.notify).toHaveBeenLastCalledWith(expect.stringContaining("specs/write-the-spec.md"), "info");
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);
	});

	it("opens a new window and server for the revision after feedback, keeping history", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("topic", h.ctx);

		writeSpec("specs/topic.md", "# SPEC: one");
		const first = await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		const firstUrl = (first.details as { url: string }).url;
		expect(h.openBrowser).toHaveBeenCalledTimes(1);

		// Feedback closes the review server shortly after the decision.
		expect(await decide(firstUrl, "deny")).toBe(200);
		await waitUntilClosed(firstUrl);

		// The next revision must get its own server and its own window.
		writeSpec("specs/topic.md", "# SPEC: one\n\nA second paragraph.");
		const second = await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", {
			path: "specs/topic.md",
		});
		const secondUrl = (second.details as { url: string }).url;

		expect(secondUrl).not.toBe(firstUrl);
		expect(h.openBrowser).toHaveBeenCalledTimes(2);
		const state = await reviewState(secondUrl);
		expect(state.totalVersions).toBe(2);
		expect(state.history.map((entry) => entry.n)).toEqual([2, 1]);

		await handler("off", h.ctx);
	});

	it("restarts a closed review server when the page is reopened", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("topic", h.ctx);

		writeSpec("specs/topic.md", "# SPEC: one");
		const first = await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		const firstUrl = (first.details as { url: string }).url;
		expect(await decide(firstUrl, "deny")).toBe(200);
		await waitUntilClosed(firstUrl);

		h.notify.mockClear();
		await handler("open", h.ctx);
		expect(h.openBrowser).toHaveBeenCalledTimes(2);
		const notified = String(h.notify.mock.calls.at(-1)?.[0] ?? "");
		const secondUrl = /http:\/\/\S+/.exec(notified)?.[0] ?? "";
		expect(secondUrl).not.toBe("");
		expect(secondUrl).not.toBe(firstUrl);
		expect((await reviewState(secondUrl)).totalVersions).toBe(1);

		await handler("off", h.ctx);
	});

	it("closes from the page without a decision or an agent message", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("topic", h.ctx);
		writeSpec("specs/topic.md", "# SPEC: one");
		const submitted = await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		const url = (submitted.details as { url: string }).url;
		const messagesBefore = h.sendUserMessage.mock.calls.length;

		const parsed = new URL(url);
		const response = await fetch(`http://127.0.0.1:${parsed.port}/api/close`, {
			method: "POST",
			headers: { "x-plan-token": parsed.searchParams.get("t") ?? "" },
		});
		expect(response.status).toBe(200);
		await waitUntilClosed(url);
		expect(h.sendUserMessage).toHaveBeenCalledTimes(messagesBefore);
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL); // closing is not leaving the phase

		await handler("open", h.ctx);
		expect(h.openBrowser).toHaveBeenCalledTimes(2);
		await handler("off", h.ctx);
	});

	it("refuses to start twice and can be turned off", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("topic", h.ctx);
		await handler("topic", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(expect.stringContaining("already reviewing a spec"), "warning");

		await handler("off", h.ctx);
		expect(h.control.restore).toHaveBeenCalled();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
	});

	it("refuses to start while ask-uat is open", async () => {
		const h = harness();
		h.pi.setActiveTools([...h.activeTools(), "uat_item"]);
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("ask-uat"), "warning");
	});

	it("refuses to start while the agent is still running", async () => {
		const h = harness();
		const busy = { ...h.ctx, isIdle: () => false } as ExtensionContext;
		await h.commands.get(SPEC_COMMAND)!.handler("topic", busy);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("still running"), "warning");
	});

	it("reads framework readiness from the main checkout in a linked worktree", async () => {
		const main = mkdtempSync(join(tmpdir(), "plan-main-"));
		const parent = mkdtempSync(join(tmpdir(), "plan-worktrees-"));
		const linked = join(parent, "linked");
		const git = (cwd: string, args: string[]) =>
			execFileSync("git", ["-C", cwd, ...args], { stdio: "ignore" });
		try {
			git(main, ["init", "-q"]);
			writeFileSync(join(main, "tracked.txt"), "one\n", "utf8");
			git(main, ["add", "tracked.txt"]);
			git(main, ["-c", "user.email=test@example.com", "-c", "user.name=test", "commit", "-qm", "init"]);
			git(main, ["worktree", "add", "-qb", "plan-review", linked]);
			mkdirSync(join(main, ".agents/framework"), { recursive: true });
			writeFileSync(join(main, ".agents/framework/state.toml"), 'version = 1\ntool = "test"\n', "utf8");
			writeFileSync(join(main, "AGENTS.md"), "# demo\n", "utf8");
			mkdirSync(join(main, ".agents/memory"), { recursive: true });
			writeFileSync(join(main, ".agents/memory/README.md"), "# contract\n", "utf8");
			mkdirSync(join(main, ".agents/implementations"), { recursive: true });

			const h = harness();
			const linkedCtx = { ...h.ctx, cwd: linked } as ExtensionContext;
			const handler = h.commands.get(SPEC_COMMAND)!.handler;
			await handler("topic", linkedCtx);
			expect(h.notify).not.toHaveBeenCalledWith(
				expect.stringContaining("no complete agent framework"),
				"info",
			);
			await handler("off", linkedCtx);
		} finally {
			rmSync(main, { recursive: true, force: true });
			rmSync(parent, { recursive: true, force: true });
		}
	});
});

describe("phase integration", () => {
	it("exits ask mode before enabling the broader spec-review tool surface", async () => {
		const h = harness();
		const exit = vi.fn();
		setAskControl({ isActive: () => true, exit });
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		expect(exit).toHaveBeenCalledWith(h.ctx);
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
	});

	it("clears both current and pre-rename submit markers", async () => {
		const h = harness();
		h.pi.setActiveTools([...h.activeTools(), LEGACY_SPEC_PHASE_TOOL]);
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("topic", h.ctx);
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
		expect(h.activeTools()).not.toContain(LEGACY_SPEC_PHASE_TOOL);
		await handler("off", h.ctx);
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		expect(h.activeTools()).not.toContain(LEGACY_SPEC_PHASE_TOOL);
	});

	it("does not overwrite a permission policy the operator changed mid-review", async () => {
		const h = harness();
		const off = { enabled: false, modes: { inRead: "allow", inWrite: "allow", outRead: "allow", outWrite: "ask" } };
		const defaults = { enabled: true, modes: { inRead: "allow", inWrite: "allow", outRead: "allow", outWrite: "ask" } };
		const manual = { enabled: true, modes: { inRead: "ask", inWrite: "ask", outRead: "deny", outWrite: "deny" } };
		h.control.snapshot
			.mockReturnValueOnce(off as never)
			.mockReturnValueOnce(defaults as never)
			.mockReturnValueOnce(manual as never);
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("topic", h.ctx);
		await handler("off", h.ctx);
		expect(h.control.restore).not.toHaveBeenCalled();
		expect(h.control.disable).not.toHaveBeenCalled();
	});

	it("starts a fresh review session for the next spec after leaving", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("first", h.ctx);
		writeSpec("specs/first.md", "# SPEC: first");
		const first = await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/first.md" });
		expect(first.content[0].text).toContain("Submitted v1 of 1");
		await handler("off", h.ctx);
		await handler("second", h.ctx);
		writeSpec("specs/second.md", "# SPEC: second");
		const second = await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/second.md" });
		expect(second.content[0].text).toContain("Submitted v1 of 1");
		expect(h.openBrowser).toHaveBeenCalledTimes(2);
	});

	it("drops spec state and closes the review when the pi session changes", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		writeSpec("specs/topic.md", "# SPEC: topic");
		await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		const nextCtx = {
			...h.ctx,
			sessionManager: { getSessionId: () => "next-session" },
		} as unknown as ExtensionContext;
		h.handlers.session_start![0]!({ systemPrompt: "" }, nextCtx);
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		expect(h.control.restore).not.toHaveBeenCalled();
	});
});

describe("armed bare command", () => {
	const arm = (h: Harness) => h.commands.get(SPEC_COMMAND)!.handler("", h.ctx);
	const send = (h: Harness, event: InputEvent) => h.inputs[0]!(event, h.ctx);

	it("nothing happens until the brief arrives", async () => {
		const h = harness();
		await arm(h);
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		expect(h.control.enableDefaults).not.toHaveBeenCalled();
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("armed"), "info");
	});

	it("turns the next message into the kickoff, verbatim, and starts the phase", async () => {
		const h = harness();
		await arm(h);
		h.notify.mockClear();
		const brief = [
			"Add an armed entry for ask-spec",
			"",
			"Second paragraph, kept word for word, with `code` and a list:",
			"- one",
			"- two",
		].join("\n");

		const result = send(h, briefEvent(brief));
		expect(result).toMatchObject({ action: "transform" });
		const transformed = result?.action === "transform" ? result.text : "";
		expect(transformed).toContain(brief);
		expect(transformed).toContain("Target file: `specs/add-an-armed-entry-for-ask-spec.md`");
		expect(transformed).toContain("Start spec review.");

		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
		expect(h.control.enableDefaults).toHaveBeenCalledWith(h.ctx);
		expect(h.notify).toHaveBeenCalledWith(
			expect.stringContaining("specs/add-an-armed-entry-for-ask-spec.md"),
			"info",
		);
		// The transformed input is the message; nothing is sent a second time.
		expect(h.sendUserMessage).not.toHaveBeenCalled();
	});

	it("has the banner and the submit tool already on for that turn", async () => {
		const h = harness();
		await arm(h);
		send(h, briefEvent("armed banner"));
		const injected = h.handlers.before_agent_start![0]!({ systemPrompt: "base" });
		expect(injected?.systemPrompt).toContain("[ASK-SPEC — SPEC REVIEW]");
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
	});

	it("stops arming once the brief is used", async () => {
		const h = harness();
		await arm(h);
		send(h, briefEvent("first brief"));
		expect(send(h, briefEvent("a second, unrelated message"))).toBeUndefined();
	});

	it("keeps arming past commands and extension-sent messages", async () => {
		const h = harness();
		await arm(h);
		expect(send(h, briefEvent("/ask-perm allow"))).toBeUndefined();
		expect(send(h, briefEvent("dispatched by autostart", "extension"))).toBeUndefined();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		// Still armed: the operator's own message is the brief.
		expect(send(h, briefEvent("the real brief"))).toMatchObject({ action: "transform" });
	});

	it("cancels with the bare command again, and with `off`", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;

		await arm(h);
		await handler("", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("pending requirement cancelled"),
			"info",
		);
		expect(send(h, briefEvent("too late"))).toBeUndefined();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);

		await arm(h);
		await handler("off", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("pending requirement cancelled"),
			"info",
		);
		expect(send(h, briefEvent("also too late"))).toBeUndefined();
	});

	it("accepts a brief that starts with a path rather than a real command", async () => {
		const h = harness();
		await arm(h);
		const result = send(h, briefEvent("/tmp contains the fixtures\n\nKeep the exporter unchanged."));
		expect(result).toMatchObject({ action: "transform" });
		expect(result?.action === "transform" ? result.text : "").toContain("/tmp contains the fixtures");
	});

	it("replaces the armed brief when a topic is given instead", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await arm(h);
		await handler("topic", h.ctx);

		// `off` must leave the active phase, not merely cancel the old wait.
		await handler("off", h.ctx);
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		expect(h.notify).toHaveBeenLastCalledWith(expect.stringContaining("spec mode off"), "info");
		expect(send(h, briefEvent("an unrelated later message"))).toBeUndefined();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
	});

	it("does not enter over UAT if it opened while the brief was pending", async () => {
		const h = harness();
		await arm(h);
		h.pi.setActiveTools([...h.activeTools(), UAT_PHASE_TOOL]);
		h.notify.mockClear();

		expect(send(h, briefEvent("must not start spec over UAT"))).toBeUndefined();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("ask-uat is open"), "warning");

		// The blocked attempt cancels the wait instead of arming a later surprise.
		h.pi.setActiveTools(h.activeTools().filter((name) => name !== UAT_PHASE_TOOL));
		expect(send(h, briefEvent("a later ordinary message"))).toBeUndefined();
	});

	it("does not enter during streaming if the agent started while armed", async () => {
		const h = harness();
		await arm(h);
		h.notify.mockClear();

		const queued = { ...briefEvent("queued while streaming"), streamingBehavior: "followUp" } as const;
		expect(send(h, queued)).toBeUndefined();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		expect(h.notify).toHaveBeenCalledWith(expect.stringContaining("still running"), "warning");
		expect(send(h, briefEvent("after the run"))).toBeUndefined();
	});

	it("drops the armed state when the session changes", async () => {
		const h = harness();
		await arm(h);
		const nextCtx = {
			...h.ctx,
			sessionManager: { getSessionId: () => "next-session" },
		} as unknown as ExtensionContext;
		h.handlers.session_start![0]!({ systemPrompt: "" }, nextCtx);
		expect(h.inputs[0]!(briefEvent("from the old session"), h.ctx)).toBeUndefined();
	});

	it("does nothing at all when not armed", async () => {
		const h = harness();
		expect(h.inputs[0]!(briefEvent("just a normal message"), h.ctx)).toBeUndefined();
	});
});

describe("spec gate", () => {
	const gate = (h: Harness) => h.gates.find((entry) => entry.name === "spec");

	it("blocks writing anything but markdown while reviewing", async () => {
		const h = harness();
		const evaluate = gate(h)!.evaluate;
		const write = (path: string): ToolCallEvent => ({ toolName: "write", input: { path } }) as unknown as ToolCallEvent;

		expect(evaluate(write("src/features/x.ts"))).toBeUndefined();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		expect(evaluate(write("src/features/x.ts"))).toMatchObject({ kind: "block" });
		expect(evaluate(write("specs/topic.md"))).toBeUndefined();
		expect(evaluate(write("/tmp/outside.md"))).toMatchObject({ kind: "block" });
		expect(evaluate(write("../outside.md"))).toMatchObject({ kind: "block" });
		symlinkSync(agentDir, join(workDir, "linked"), "dir");
		expect(evaluate(write("linked/escape.md"))).toMatchObject({ kind: "block" });
	});

	it("stays out of the way when spec mode is off", () => {
		const h = harness();
		const event = { toolName: "edit", input: { path: "src/a.ts" } } as unknown as ToolCallEvent;
		expect(gate(h)!.evaluate(event)).toBeUndefined();
	});
});

describe("spec_submit", () => {
	it("reads the file, snapshots a revision and opens the review once", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		writeSpec("specs/topic.md", "# SPEC: topic\n\nfirst step");
		const tool = h.tools.get(SPEC_SUBMIT_TOOL)!;

		const first = await tool.execute("id", { path: "specs/topic.md" });
		expect(first.content[0].text).toContain("Submitted v1 of 1");
		expect(h.openBrowser).toHaveBeenCalledTimes(1);

		writeSpec("specs/topic.md", "# SPEC: topic\n\nsecond step");
		const second = await tool.execute("id", { path: "specs/topic.md" });
		expect(second.content[0].text).toContain("Submitted v2 of 2");
		expect(h.openBrowser).toHaveBeenCalledTimes(1);
	});

	it("tells the model to write the file when it does not exist", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		const result = await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/missing.md" });
		expect(result.content[0].text).toContain("Write the spec file first");
	});

	it("refuses to submit non-markdown or out-of-workspace files", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		const tool = h.tools.get(SPEC_SUBMIT_TOOL)!;
		expect((await tool.execute("id", { path: "src/a.ts" })).content[0].text).toContain("inside the workspace");
		expect((await tool.execute("id", { path: "/tmp/outside.md" })).content[0].text).toContain("inside the workspace");
	});

	it("refuses to submit outside spec mode", async () => {
		const h = harness();
		const result = await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/x.md" });
		expect(result.content[0].text).toContain("Spec mode is off");
	});

	it("turns an approval into a message and leaves the phase", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		writeSpec("specs/topic.md", "# SPEC: topic\n\nfirst step");
		await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		const url = h.openBrowser.mock.calls[0][0] as string;

		expect(await decide(url, "approve")).toBe(200);
		await vi.waitFor(() => expect(h.sendUserMessage).toHaveBeenCalledTimes(2), { timeout: 5000 });
		const message = h.sendUserMessage.mock.calls[1][0] as string;
		expect(message).toContain("## Spec approved");
		expect(message).toContain("start implementing");
		// The approved revision is quoted back (the file may have changed since
		// the submit), and the model is told to track the work in the todo list.
		expect(message).toContain("### Approved spec (specs/topic.md)");
		expect(message).toContain("# SPEC: topic\n\nfirst step");
		expect(message).toContain("Record the implementation work in the todo list");
		expect(message).not.toContain("call `record_change`");
		expect(h.control.restore).toHaveBeenCalled();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
	});

	it("switches to the page-selected model before sending the decision", async () => {
		const h = harness();
		const url = await openReview(h);
		expect(await postJson(url, "/api/model", { key: "other/alt-model" })).toBe(200);
		const order: string[] = [];
		h.setModel.mockClear();
		h.sendUserMessage.mockClear();
		h.setModel.mockImplementation(async () => {
			order.push("setModel");
			return true;
		});
		h.sendUserMessage.mockImplementation(() => {
			order.push("sendUserMessage");
		});
		expect(await decide(url, "deny")).toBe(200);
		await vi.waitFor(() => expect(order).toEqual(["setModel", "sendUserMessage"]), { timeout: 5000 });
		expect(h.setModel).toHaveBeenCalledWith(
			expect.objectContaining({ provider: "other", id: "alt-model" }),
		);
	});

	it("warns and still sends when the selected model cannot be activated", async () => {
		for (const mode of ["false", "throw"] as const) {
			const h = harness();
			const url = await openReview(h);
			expect(await postJson(url, "/api/model", { key: "other/alt-model" })).toBe(200);
			h.setModel.mockClear();
			h.sendUserMessage.mockClear();
			h.notify.mockClear();
			if (mode === "false") h.setModel.mockResolvedValue(false);
			else h.setModel.mockRejectedValue(new Error("auth broke"));
			expect(await decide(url, "approve")).toBe(200);
			await vi.waitFor(() => expect(h.sendUserMessage).toHaveBeenCalledTimes(1), { timeout: 5000 });
			expect(h.notify).toHaveBeenCalledWith(
				expect.stringContaining("could not switch to other/alt-model"),
				"warning",
			);
			// Approval still leaves the phase even though the switch failed.
			expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		}
	});

	it("skips setModel when the selected model is already active", async () => {
		const h = harness();
		const url = await openReview(h);
		h.setModel.mockClear();
		expect(await decide(url, "deny")).toBe(200);
		await vi.waitFor(() => expect(h.sendUserMessage).toHaveBeenCalledTimes(2), { timeout: 5000 });
		expect(h.setModel).not.toHaveBeenCalled();
	});

	it("does not send if the phase closed while the model switch was pending", async () => {
		const h = harness();
		const url = await openReview(h);
		expect(await postJson(url, "/api/model", { key: "other/alt-model" })).toBe(200);
		let release: ((value: boolean) => void) | undefined;
		h.setModel.mockImplementation(() => new Promise<boolean>((resolve) => {
			release = resolve;
		}));
		h.sendUserMessage.mockClear();
		expect(await decide(url, "deny")).toBe(200);
		await vi.waitFor(() => expect(release).toBeDefined(), { timeout: 5000 });
		await h.commands.get(SPEC_COMMAND)!.handler("off", h.ctx);
		release?.(true);
		await new Promise((resolve) => setTimeout(resolve, 100));
		expect(h.sendUserMessage).not.toHaveBeenCalled();
	});

	it("drops a browser decision that arrives after spec mode was closed", async () => {
		const h = harness();
		const handler = h.commands.get(SPEC_COMMAND)!.handler;
		await handler("topic", h.ctx);
		writeSpec("specs/topic.md", "# SPEC: topic");
		await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		const url = h.openBrowser.mock.calls[0][0] as string;
		expect(await decide(url, "deny")).toBe(200);
		await handler("off", h.ctx);
		await new Promise((resolve) => setTimeout(resolve, 100));
		// Only the kickoff was sent; the stale review cannot start another turn.
		expect(h.sendUserMessage).toHaveBeenCalledTimes(1);
	});

	it("turns a denial into feedback but keeps reviewing", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		writeSpec("specs/topic.md", "# SPEC: topic\n\nfirst step");
		await h.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		const url = h.openBrowser.mock.calls[0][0] as string;

		expect(await decide(url, "deny")).toBe(200);
		await vi.waitFor(() => expect(h.sendUserMessage).toHaveBeenCalledTimes(2), { timeout: 5000 });
		const message = h.sendUserMessage.mock.calls[1][0] as string;
		expect(message).toContain("## Spec feedback");
		expect(message).toContain("No specific annotations were left");
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
		expect(h.control.restore).not.toHaveBeenCalled();
	});
});

describe("prompt injection", () => {
	const start = (h: Harness, prompt: string) => {
		const handler = h.handlers.before_agent_start?.[0];
		expect(handler).toBeDefined();
		return handler!({ systemPrompt: prompt });
	};

	it("appends the spec framework only while reviewing", async () => {
		const h = harness();
		expect(start(h, "base")).toBeUndefined();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		const injected = start(h, "base");
		expect(injected?.systemPrompt).toContain("base");
		expect(injected?.systemPrompt).toContain("[ASK-SPEC — SPEC REVIEW]");
		expect(injected?.systemPrompt).toContain("spec_submit");
		expect(injected?.systemPrompt).toContain("[ASK-SPEC — INTERVIEW]");
		expect(injected?.systemPrompt).toContain("ask in plain text");
	});

	it("names the question tool only when it is active", async () => {
		const h = harness();
		h.pi.setActiveTools([...h.activeTools(), "ask_user_question"]);
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		const injected = start(h, "base");
		expect(injected?.systemPrompt).toContain("`ask_user_question` is available");
	});
});

describe("plan write boundary", () => {
	it("blocks a bash write to a non-markdown project path", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		const gate = h.gates.find((entry) => entry.name === "spec");
		expect(gate).toBeDefined();
		const evaluate = (command: string) =>
			gate!.evaluate({ toolName: "bash", input: { command } } as ToolCallEvent);

		expect(evaluate("echo x > src/a.ts")?.kind).toBe("block");
		expect(evaluate("cp a.ts b.ts")?.kind).toBe("block");
		expect(evaluate("echo x > specs/notes.md")).toBeUndefined();
		expect(evaluate("echo x > /tmp/scratch.txt")).toBeUndefined();
		expect(evaluate("ls src")).toBeUndefined();
	});
});

describe("model policy", () => {
	it("only switches models through the shared submit helper", () => {
		const root = join(process.cwd(), "src", "features", "spec");
		for (const file of readdirSync(root)) {
			if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
			const source = readFileSync(join(root, file), "utf8");
			expect(source, file).not.toMatch(/\bpi\.setModel\b/);
			expect(source, file).not.toContain(".setModel(");
		}
		expect(readFileSync(join(root, "index.ts"), "utf8")).toContain("applyModelSelection");
	});
});

describe("restore", () => {
	/** Fixed clock for seeded store sessions, so labels and ordering are stable. */
	const at = (seconds: number) => new Date(Date.UTC(2026, 11, 4, 10, 0, seconds));

	it("says there is nothing to restore and runs nothing", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("--restore", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("no unfinished spec review"),
			"info",
		);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
		expect(h.openBrowser).not.toHaveBeenCalled();
	});

	it("accepts the bare `restore` spelling as well as `--restore`", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("restore", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("no unfinished spec review"),
			"info",
		);
	});

	it("refuses to restore while a review is already active", async () => {
		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("topic", h.ctx);
		await h.commands.get(SPEC_COMMAND)!.handler("--restore", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("already reviewing"),
			"warning",
		);
	});

	it("resumes an interrupted review in the same session, page and history", async () => {
		// Session one: a review starts, v1 is submitted, the process dies.
		const h1 = harness();
		await h1.commands.get(SPEC_COMMAND)!.handler("topic", h1.ctx);
		writeSpec("specs/topic.md", "# SPEC: one");
		await h1.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });

		// Session two: a fresh registration over the same agent dir and workspace.
		const h2 = harness();
		await h2.commands.get(SPEC_COMMAND)!.handler("--restore", h2.ctx);
		expect(h2.activeTools()).toContain(SPEC_SUBMIT_TOOL);
		expect(h2.notify).toHaveBeenCalledWith(
			expect.stringContaining("restored \"topic\" at v1"),
			"info",
		);
		expect(h2.sendUserMessage).toHaveBeenCalledTimes(1);
		const message = String(h2.sendUserMessage.mock.calls[0]![0]);
		expect(message).toContain("Resume spec review — do not start over.");
		expect(message).toContain("Target file: `specs/topic.md`");
		expect(message).toContain("has not decided on this revision yet");
		expect(h2.openBrowser).toHaveBeenCalledTimes(1);

		// A new submit lands in the SAME review session: v2, not a new directory.
		writeSpec("specs/topic.md", "# SPEC: one\n\nSecond paragraph.");
		const second = await h2.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", {
			path: "specs/topic.md",
		});
		expect(second.content[0]!.text).toContain("Submitted v2 of 2");
		await h2.commands.get(SPEC_COMMAND)!.handler("off", h2.ctx);
	});

	it("re-delivers the last feedback when the crash followed a denial", async () => {
		const h1 = harness();
		await h1.commands.get(SPEC_COMMAND)!.handler("topic", h1.ctx);
		writeSpec("specs/topic.md", "# SPEC: one");
		const first = await h1.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		expect(await decide((first.details as { url: string }).url, "deny")).toBe(200);
		await waitUntilClosed((first.details as { url: string }).url);

		const h2 = harness();
		await h2.commands.get(SPEC_COMMAND)!.handler("--restore", h2.ctx);
		expect(h2.activeTools()).toContain(SPEC_SUBMIT_TOOL);
		const message = String(h2.sendUserMessage.mock.calls[0]![0]);
		expect(message).toContain("Resume spec review");
		expect(message).toContain("## Spec feedback — v1 of 1");
		expect(message).toContain("change only the annotated blocks");
	});

	it("does not offer a review that was approved", async () => {
		const h1 = harness();
		await h1.commands.get(SPEC_COMMAND)!.handler("topic", h1.ctx);
		writeSpec("specs/topic.md", "# SPEC: one");
		const first = await h1.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });
		expect(await decide((first.details as { url: string }).url, "approve")).toBe(200);
		await waitUntilClosed((first.details as { url: string }).url);

		const h2 = harness();
		await h2.commands.get(SPEC_COMMAND)!.handler("--restore", h2.ctx);
		expect(h2.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("no unfinished spec review"),
			"info",
		);
		expect(h2.sendUserMessage).not.toHaveBeenCalled();
	});

	it("ignores unfinished reviews from another project", async () => {
		const other = mkdtempSync(join(tmpdir(), "plan-other-"));
		try {
			const h1 = harness();
			const otherCtx = { ...h1.ctx, cwd: other } as ExtensionContext;
			await h1.commands.get(SPEC_COMMAND)!.handler("topic", otherCtx);
			mkdirSync(join(other, "specs"), { recursive: true });
			writeFileSync(join(other, "specs/topic.md"), "# SPEC: one");
			await h1.tools.get(SPEC_SUBMIT_TOOL)!.execute("id", { path: "specs/topic.md" });

			const h2 = harness();
			await h2.commands.get(SPEC_COMMAND)!.handler("--restore", h2.ctx);
			expect(h2.notify).toHaveBeenLastCalledWith(
				expect.stringContaining("no unfinished spec review"),
				"info",
			);
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	it("restores a legacy review whose spec file lives in this project", async () => {
		writeSpec("specs/legacy.md", "# SPEC: legacy");
		createSpecSession({
			agentDir,
			slug: "legacy",
			text: "# SPEC: legacy",
			source: "specs/legacy.md",
			now: at(0),
		});

		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("--restore", h.ctx);
		expect(h.sendUserMessage.mock.calls[0]![0]).toContain("Target file: `specs/legacy.md`");
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
	});

	it("asks which review to restore when several are unfinished", async () => {
		writeSpec("specs/a.md", "# SPEC: a");
		createSpecSession({ agentDir, slug: "a", text: "# SPEC: a", source: "specs/a.md", now: at(0) });
		writeSpec("specs/b.md", "# SPEC: b");
		createSpecSession({ agentDir, slug: "b", text: "# SPEC: b", source: "specs/b.md", now: at(30) });

		const h = harness();
		h.select.mockImplementation(async (_title: string, labels: string[]) =>
			labels.find((label) => label.startsWith("b ")) ?? labels[1],
		);
		await h.commands.get(SPEC_COMMAND)!.handler("--restore", h.ctx);
		expect(h.select).toHaveBeenCalledTimes(1);
		expect(String(h.sendUserMessage.mock.calls[0]![0])).toContain("Target file: `specs/b.md`");
		expect(h.activeTools()).toContain(SPEC_SUBMIT_TOOL);
	});

	it("cancels quietly when the picker is dismissed", async () => {
		writeSpec("specs/a.md", "# SPEC: a");
		createSpecSession({ agentDir, slug: "a", text: "# SPEC: a", source: "specs/a.md", now: at(0) });
		writeSpec("specs/b.md", "# SPEC: b");
		createSpecSession({ agentDir, slug: "b", text: "# SPEC: b", source: "specs/b.md", now: at(30) });

		const h = harness();
		h.select.mockResolvedValue(undefined);
		await h.commands.get(SPEC_COMMAND)!.handler("--restore", h.ctx);
		expect(h.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("restore cancelled"),
			"info",
		);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
	});

	it("refuses to pick between several reviews without a UI", async () => {
		writeSpec("specs/a.md", "# SPEC: a");
		createSpecSession({ agentDir, slug: "a", text: "# SPEC: a", source: "specs/a.md", now: at(0) });
		writeSpec("specs/b.md", "# SPEC: b");
		createSpecSession({ agentDir, slug: "b", text: "# SPEC: b", source: "specs/b.md", now: at(30) });

		const h = harness();
		const headless = { ...h.ctx, hasUI: false } as ExtensionContext;
		await h.commands.get(SPEC_COMMAND)!.handler("--restore", headless);
		expect(h.notify).toHaveBeenLastCalledWith(
			expect.stringContaining("needs an interactive session"),
			"warning",
		);
		expect(h.sendUserMessage).not.toHaveBeenCalled();
		expect(h.activeTools()).not.toContain(SPEC_SUBMIT_TOOL);
	});

	it("quotes the stored snapshot when the spec file is gone from disk", async () => {
		createSpecSession({
			agentDir,
			slug: "gone",
			text: "# SPEC: gone\n\nOnly paragraph.",
			source: "specs/gone.md",
			projectRoot: workDir,
			now: at(0),
		});

		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("--restore", h.ctx);
		const message = String(h.sendUserMessage.mock.calls[0]![0]);
		expect(message).toContain("The spec file is missing on disk");
		expect(message).toContain("# SPEC: gone\n\nOnly paragraph.");
	});

	it("stamps the restoring workspace onto a legacy session", async () => {
		writeSpec("specs/legacy.md", "# SPEC: legacy");
		const session = createSpecSession({
			agentDir,
			slug: "legacy-stamp",
			text: "# SPEC: legacy",
			source: "specs/legacy.md",
			now: at(0),
		});
		expect(session.projectRoot).toBeUndefined();

		const h = harness();
		await h.commands.get(SPEC_COMMAND)!.handler("--restore", h.ctx);
		const stamped = JSON.parse(
			readFileSync(join(session.dir, "state.json"), "utf8"),
		) as { projectRoot?: string };
		expect(stamped.projectRoot).toBe(workDir);
	});
});
