/**
 * UAT server — the acceptance page, served from inside the pi process.
 *
 * Routes (all behind the shared token/Host/Origin shell):
 *   GET  /api/state    → derived acceptance state (items, pending records, counts)
 *   POST /api/toggle   → {item, checked}: append a check/uncheck event
 *   POST /api/reject   → {item, note}: save a send-back draft without delivering it
 *   POST /api/send     → {item, note}: save the note and deliver this one item now
 *   POST /api/unreject → {item}: withdraw a send-back
 *   POST /api/exit     → leave the phase without sending anything
 *   GET  /api/report   → raw text of one change record (evidence in a drawer)
 *   GET  /api/events   → SSE; any change (from this process or another) arrives
 *                        as a `state` event, and `closed` announces the end
 *
 * Decisions write their events immediately; Send back saves the note and
 * delivers that single item straight to the agent, leaving the page open.
 * The watcher exists because the ledger is a file: another pi session may
 * append to it (or the main session may start/stop working) while this page is
 * open, and the page must converge without a reload.
 */
import { statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_REJECT_NOTE, UAT_WATCH_MS } from "./constants.js";
import {
	appendEvent,
	ledgerPath,
	newEventId,
	type ChangelogEntryPayload,
	type UatItemView,
	type UatState,
} from "./ledger.js";
import {
	ChangelogWriteError,
	readChangelogFiles,
	writeChangelogEntries,
	type ChangelogFilesView,
} from "./changelog.js";
import { parseLang } from "./language.js";
import { readRecordText } from "./records.js";
import { loadSnapshot } from "./state.js";
import { bindHost, isWsl, urlHost } from "../../lib/opener.js";
import { startWebServer, type WebServerHandle } from "../../lib/web-review.js";

/** The Changelog tab's payload: ledger-derived draft plus the files on disk. */
export interface UatChangelogPayload {
	files: ChangelogFilesView;
	draft: ChangelogEntryPayload[];
	generatedAt?: string;
	/** Whether a draft event exists at all (an empty draft still counts). */
	hasDraft: boolean;
	/** Records waiting to be drafted: live items minus sent back minus written. */
	candidates: number;
}

export interface UatPayload extends Omit<UatState, "changelog"> {
	root: string;
	/** Malformed ledger lines (a corrupt stream must not look like an empty one). */
	skipped: number;
	/** Minimal record index for the evidence drawer. */
	records: Array<{ id: string; title: string; at?: string }>;
	/** True while the main session is running a turn (not whether a child is). */
	agentBusy: boolean;
	changelog: UatChangelogPayload;
}

export function buildUatPayload(root: string, agentBusy = false): UatPayload {
	const snapshot = loadSnapshot(root);
	const { changelog, ...rest } = snapshot.state;
	return {
		...rest,
		root,
		skipped: snapshot.skipped,
		agentBusy,
		records: snapshot.records.map((record) => ({
			id: record.id,
			title: record.title,
			at: record.at,
		})),
		changelog: {
			files: readChangelogFiles(root),
			draft: changelog.draft,
			generatedAt: changelog.generatedAt,
			hasDraft: changelog.hasDraft,
			candidates: changelog.candidates.length,
		},
	};
}

/** Identity of one draft entry, used to reject saves made from a stale page. */
function entryKey(entry: { zh: string; en: string; reports: readonly string[] }): string {
	return JSON.stringify([entry.zh, entry.en, entry.reports]);
}

export interface StartUatServerOptions {
	root: string;
	assetsDir?: string;
	portStart?: number;
	portAttempts?: number;
	bindHost?: string;
	urlHost?: string;
	/** Clock injection (tests). */
	now?: () => Date;
	/** Called on every request, for the idle timeout. */
	onActivity?: () => void;
	watchMs?: number;
	/** True while the main session is running: exit must not close mid-turn. */
	isBusy?: () => boolean;
	/** Deliver one saved send-back to the agent; throwing keeps the page open. */
	onSend?: (item: UatItemView) => void;
	/** Ask the agent to rewrite the round summary; throwing keeps the page open. */
	onRegenerate?: () => void;
	/** Ask the agent to draft changelog entries; throwing keeps the page open. */
	onChangelogGenerate?: () => void;
	/** Leave the phase after the HTTP response has flushed. */
	onClose?: (reason: "exit") => void;
}

export interface UatServerHandle {
	url: string;
	port: number;
	token: string;
	close: (reason?: string) => Promise<void>;
	broadcast: (event: string, data: unknown) => void;
}

export async function startUatServer(options: StartUatServerOptions): Promise<UatServerHandle> {
	const assetsDir = options.assetsDir ?? fileURLToPath(new URL("./assets/", import.meta.url));
	const now = options.now ?? (() => new Date());
	const watchMs = options.watchMs ?? UAT_WATCH_MS;
	const touch = options.onActivity ?? (() => {});

	const payload = (): UatPayload =>
		buildUatPayload(options.root, options.isBusy?.() === true);

	const signature = (): string => {
		const parts: string[] = [`b:${options.isBusy?.() === true ? 1 : 0}`];
		try {
			const stat = statSync(ledgerPath(options.root));
			parts.push(`l:${stat.size}:${stat.mtimeMs}`);
		} catch {
			parts.push("l:none");
		}
		try {
			const stat = statSync(join(options.root, ".agents/implementations"));
			parts.push(`r:${stat.mtimeMs}`);
		} catch {
			parts.push("r:none");
		}
		return parts.join("|");
	};

	let handle: WebServerHandle | undefined;
	let lastSignature = signature();
	// Once Exit has been accepted, no later write may change the ledger: an
	// in-flight note save must not alter the closed page state.
	let closing = false;

	const server = await startWebServer({
		assetsDir,
		portStart: options.portStart,
		portAttempts: options.portAttempts,
		bindHost: options.bindHost ?? bindHost(isWsl()),
		urlHost: options.urlHost ?? urlHost(isWsl()),
		routes: async (ctx) => {
			touch();
			const guardClosing = (): boolean => {
				if (!closing) return false;
				ctx.json({ error: "the page is closing", code: "closing" }, 409);
				return true;
			};

			if (ctx.url.pathname === "/api/state" && ctx.req.method === "GET") {
				ctx.json(payload());
				return true;
			}

			if (ctx.url.pathname === "/api/toggle" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				const body = (await ctx.readBody()) as { item?: unknown; checked?: unknown };
				const item = typeof body.item === "string" ? body.item : "";
				if (typeof body.checked !== "boolean") {
					ctx.json({ error: "checked must be a boolean", code: "bad-request" }, 400);
					return true;
				}
				const checked = body.checked;
				const snapshot = loadSnapshot(options.root);
				const known = snapshot.state.items.some((entry) => entry.id === item);
				if (!known) {
					ctx.json({ error: "unknown item", code: "unknown-item" }, 404);
					return true;
				}
				const at = now();
				appendEvent(ledgerPath(options.root), {
					v: 1,
					id: newEventId(at),
					ts: at.toISOString(),
					type: checked ? "check" : "uncheck",
					item,
				});

				lastSignature = signature();
				ctx.broadcast("state", { reason: "toggle" });
				ctx.json({ ok: true, state: payload() });
				return true;
			}

			if (ctx.url.pathname === "/api/reject" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				const body = (await ctx.readBody()) as { item?: unknown; note?: unknown };
				const item = typeof body.item === "string" ? body.item : "";
				if (typeof body.note !== "string") {
					ctx.json({ error: "note must be a string", code: "bad-request" }, 400);
					return true;
				}
				const note = body.note;
				if (note.length > MAX_REJECT_NOTE) {
					ctx.json(
						{
							error: `note is limited to ${MAX_REJECT_NOTE} characters`,
							code: "note-too-long",
						},
						400,
					);
					return true;
				}
				const snapshot = loadSnapshot(options.root);
				const known = snapshot.state.items.some((entry) => entry.id === item);
				if (!known) {
					ctx.json({ error: "unknown item", code: "unknown-item" }, 404);
					return true;
				}
				const at = now();
				appendEvent(ledgerPath(options.root), {
					v: 1,
					id: newEventId(at),
					ts: at.toISOString(),
					type: "reject",
					item,
					note,
				});

				lastSignature = signature();
				ctx.broadcast("state", { reason: "reject" });
				ctx.json({ ok: true, state: payload() });
				return true;
			}

			if (ctx.url.pathname === "/api/send" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				const body = (await ctx.readBody()) as { item?: unknown; note?: unknown };
				const item = typeof body.item === "string" ? body.item : "";
				if (typeof body.note !== "string") {
					ctx.json({ error: "note must be a string", code: "bad-request" }, 400);
					return true;
				}
				const note = body.note;
				if (note.length > MAX_REJECT_NOTE) {
					ctx.json(
						{
							error: `note is limited to ${MAX_REJECT_NOTE} characters`,
							code: "note-too-long",
						},
						400,
					);
					return true;
				}
				if (note.trim() === "") {
					ctx.json({ error: "note required", code: "note-required" }, 400);
					return true;
				}
				const snapshot = loadSnapshot(options.root);
				const known = snapshot.state.items.some((entry) => entry.id === item);
				if (!known) {
					ctx.json({ error: "unknown item", code: "unknown-item" }, 404);
					return true;
				}
				const at = now();
				appendEvent(ledgerPath(options.root), {
					v: 1,
					id: newEventId(at),
					ts: at.toISOString(),
					type: "reject",
					item,
					note,
				});
				const current = loadSnapshot(options.root).state.items.find(
					(entry) => entry.id === item,
				);
				if (!current) {
					ctx.json({ error: "unknown item", code: "unknown-item" }, 404);
					return true;
				}
				try {
					options.onSend?.(current);
				} catch (error) {
					console.error("ask-uat: could not send the item back", error);
					lastSignature = signature();
					ctx.broadcast("state", { reason: "reject" });
					ctx.json({ error: "could not send the item back", code: "could-not-send" }, 500);
					return true;
				}
				appendEvent(ledgerPath(options.root), {
					v: 1,
					id: newEventId(at),
					ts: at.toISOString(),
					type: "send",
					items: [item],
				});
				lastSignature = signature();
				ctx.broadcast("state", { reason: "send" });
				ctx.json({ ok: true, state: payload() });
				return true;
			}

			if (ctx.url.pathname === "/api/unreject" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				const body = (await ctx.readBody()) as { item?: unknown };
				const item = typeof body.item === "string" ? body.item : "";
				const snapshot = loadSnapshot(options.root);
				const known = snapshot.state.items.some((entry) => entry.id === item);
				if (!known) {
					ctx.json({ error: "unknown item", code: "unknown-item" }, 404);
					return true;
				}
				const at = now();
				appendEvent(ledgerPath(options.root), {
					v: 1,
					id: newEventId(at),
					ts: at.toISOString(),
					type: "unreject",
					item,
				});

				lastSignature = signature();
				ctx.broadcast("state", { reason: "unreject" });
				ctx.json({ ok: true, state: payload() });
				return true;
			}

			if (ctx.url.pathname === "/api/exit" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				if (options.isBusy?.() === true) {
					ctx.json({ error: "agent is running", code: "busy" }, 409);
					return true;
				}
				closing = true;
				ctx.json({ ok: true });
				setTimeout(() => options.onClose?.("exit"), 0).unref();
				return true;
			}

			if (ctx.url.pathname === "/api/lang" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				const body = (await ctx.readBody()) as { lang?: unknown };
				const lang = typeof body.lang === "string" ? parseLang(body.lang) : undefined;
				if (!lang) {
					ctx.json({ error: "lang must be en or cn", code: "bad-lang" }, 400);
					return true;
				}
				const at = now();
				appendEvent(ledgerPath(options.root), {
					v: 1,
					id: newEventId(at),
					ts: at.toISOString(),
					type: "lang",
					lang,
				});

				lastSignature = signature();
				ctx.broadcast("state", { reason: "lang" });
				ctx.json({ ok: true, state: payload() });
				return true;
			}

			if (ctx.url.pathname === "/api/regenerate" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				if (options.isBusy?.() === true) {
					ctx.json({ error: "agent is running", code: "busy" }, 409);
					return true;
				}
				const state = loadSnapshot(options.root).state;
				if (state.items.length === 0) {
					ctx.json({ error: "nothing to summarize", code: "no-items" }, 400);
					return true;
				}
				try {
					options.onRegenerate?.();
				} catch (error) {
					console.error("ask-uat: could not ask for the round summary", error);
					ctx.json(
						{ error: "could not ask for the round summary", code: "could-not-send" },
						500,
					);
					return true;
				}
				ctx.json({ ok: true });
				return true;
			}

			if (ctx.url.pathname === "/api/changelog/generate" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				if (options.isBusy?.() === true) {
					ctx.json({ error: "agent is running", code: "busy" }, 409);
					return true;
				}
				const state = loadSnapshot(options.root).state;
				if (state.changelog.candidates.length === 0) {
					ctx.json({ error: "nothing to draft", code: "no-candidates" }, 400);
					return true;
				}
				try {
					options.onChangelogGenerate?.();
				} catch (error) {
					console.error("ask-uat: could not ask for the changelog draft", error);
					ctx.json(
						{ error: "could not ask for the changelog draft", code: "could-not-send" },
						500,
					);
					return true;
				}
				ctx.json({ ok: true });
				return true;
			}

			if (ctx.url.pathname === "/api/changelog/write" && ctx.req.method === "POST") {
				if (guardClosing()) return true;
				const body = (await ctx.readBody()) as {
					target?: unknown;
					version?: unknown;
					entries?: unknown;
				};
				const target = body.target === "version" ? "version" : body.target === "unreleased" ? "unreleased" : undefined;
				if (!target) {
					ctx.json({ error: "target must be unreleased or version", code: "bad-request" }, 400);
					return true;
				}
				const version = typeof body.version === "string" ? body.version.trim() : undefined;
				if (target === "version" && (version === undefined || version === "")) {
					ctx.json({ error: "version is required for a version target", code: "bad-request" }, 400);
					return true;
				}
				const raw = Array.isArray(body.entries) ? body.entries : [];
				const entries: ChangelogEntryPayload[] = [];
				for (const candidate of raw) {
					if (!candidate || typeof candidate !== "object") {
						ctx.json({ error: "malformed entry", code: "bad-request" }, 400);
						return true;
					}
					const row = candidate as Record<string, unknown>;
					if (
						typeof row.zh !== "string" ||
						typeof row.en !== "string" ||
						!Array.isArray(row.reports) ||
						!row.reports.every((id) => typeof id === "string")
					) {
						ctx.json({ error: "malformed entry", code: "bad-request" }, 400);
						return true;
					}
					entries.push({ zh: row.zh, en: row.en, reports: [...(row.reports as string[])] });
				}
				if (entries.length === 0) {
					ctx.json({ error: "no entries selected", code: "nothing-selected" }, 400);
					return true;
				}

				const state = loadSnapshot(options.root).state;
				const draftKeys = new Set(state.changelog.draft.map(entryKey));
				if (entries.some((row) => !draftKeys.has(entryKey(row)))) {
					ctx.json(
						{ error: "the draft changed — reload the page", code: "stale-draft" },
						409,
					);
					return true;
				}

				let written;
				try {
					written = writeChangelogEntries(
						options.root,
						target === "version"
							? { kind: "version", version: version as string }
							: { kind: "unreleased" },
						entries,
					);
				} catch (error) {
					const code = error instanceof ChangelogWriteError ? error.code : "write-failed";
					const status = code === "write-failed" ? 500 : 409;
					ctx.json(
						{
							error: error instanceof Error ? error.message : String(error),
							code,
						},
						status,
					);
					return true;
				}

				const at = now();
				appendEvent(ledgerPath(options.root), {
					v: 1,
					id: newEventId(at),
					ts: at.toISOString(),
					type: "changelog-write",
					target: written.target,
					...(written.version === undefined ? {} : { version: written.version }),
					file: written.file,
					entries,
				});
				lastSignature = signature();
				ctx.broadcast("state", { reason: "changelog" });
				ctx.json({ ok: true, state: payload() });
				return true;
			}

			if (ctx.url.pathname === "/api/report" && ctx.req.method === "GET") {
				const id = ctx.url.searchParams.get("id") ?? "";
				const text = readRecordText(options.root, id);
				if (text === undefined) {
					ctx.json({ error: "unknown record", code: "unknown-record" }, 404);
					return true;
				}
				ctx.json({ id, text });
				return true;
			}

			return false;
		},
	});
	handle = server;

	// Another process may append to the ledger (or add a record) while the page
	// is open; converge without asking the operator to reload.
	const watcher = setInterval(() => {
		if (closing) return;
		const next = signature();
		if (next === lastSignature) return;
		lastSignature = next;
		handle?.broadcast("state", { reason: "external" });
	}, watchMs);
	watcher.unref();

	const close = async (reason = "closed"): Promise<void> => {
		clearInterval(watcher);
		closing = true;
		handle?.broadcast("closed", { reason });
		await handle?.close();
	};

	return {
		url: server.url,
		port: server.port,
		token: server.token,
		close,
		broadcast: server.broadcast,
	};
}
