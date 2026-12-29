/**
 * talk server — the reply-annotation page, served from inside pi.
 *
 * Same contract as the spec review (`/ask-spec`), minus the things a snapshot
 * does not have: no revisions, no diff, no decision. The page pulls
 * `/api/state`, writes notes and the composer draft back as the operator types,
 * and `POST /api/continue` ends the round.
 *
 * One snapshot accepts exactly one Continue. After it, every write route answers
 * 409 and the port closes: the page is a tab the operator opened, so a second
 * submit from a stale tab must not deliver a second message into the session.
 *
 * The HTTP shell (token, Host allowlist, Origin refusal, port walk, static
 * files, SSE) lives in `src/lib/web-review.ts`.
 */
import { fileURLToPath } from "node:url";
import { blockLabel, type Block } from "../review-page/blocks.js";
import type { Heading } from "../review-page/headings.js";
import { renderBlockHtml } from "../review-page/render.js";
import { bindHost, isWsl, urlHost } from "../../lib/opener.js";
import { startWebServer, type WebServerHandle } from "../../lib/web-review.js";
import { optionForKey, type ModelPickerPayload } from "../../lib/web-model-picker.js";

/** The one reply being annotated. Lives in memory; a session switch drops it. */
export interface TalkSession {
	text: string;
	blocks: Block[];
	headings: Heading[];
	/**
	 * Session title at the time the page was (re)opened.
	 *
	 * Several talk pages can be open at once across parallel sessions, and every
	 * one of them annotates "the last reply" — without this, the windows are
	 * indistinguishable. Undefined when the session has no name yet; the page
	 * falls back to its own label.
	 */
	title?: string;
	model?: string;
	at: string;
	/** Session entry id, rechecked when Continue actually arrives. */
	entryId: string;
	fingerprint: string;
	/** blockId → note. One note per block by design. */
	notes: Record<string, string>;
	/** Composer text — kept server-side so a page refresh does not erase it. */
	draft: string;
	sent: boolean;
	/** The footer switch: Continue should enter spec mode after delivering the notes. */
	specMode: boolean;
	/** False when compaction pushed the reply out of the model's context. */
	inContext: boolean;
	/** Page-level model selection key (`provider/id`); undefined means initial payload. */
	selectedModel?: string | null;
}

export interface TalkStateItem {
	id: string;
	kind: Block["kind"];
	html: string;
	label: string;
	/**
	 * The block's raw markdown.
	 *
	 * The page can annotate a rendered block but cannot rebuild markdown from
	 * HTML, and the download is exactly that rebuild. Sending the source is the
	 * only way the exported file matches the reply instead of approximating it.
	 */
	markdown: string;
}

export interface TalkStatePayload {
	mode: "talk";
	title?: string;
	reply: { model?: string; at: string; chars: number };
	items: TalkStateItem[];
	headings: Heading[];
	notes: Record<string, string>;
	draft: string;
	sent: boolean;
	specMode: boolean;
	modelPicker?: ModelPickerPayload;
}

/** Everything except the rendered HTML, which needs the renderer. */
export function buildTalkState(session: TalkSession): TalkStatePayload {
	return {
		mode: "talk",
		title: session.title,
		reply: { model: session.model, at: session.at, chars: session.text.length },
		items: session.blocks.map((block) => ({
			id: block.id,
			kind: block.kind,
			html: "",
			label: blockLabel(block),
			markdown: block.text,
		})),
		headings: session.headings,
		notes: { ...session.notes },
		draft: session.draft,
		sent: session.sent,
		specMode: session.specMode,
	};
}

/**
 * Keep only notes that point at a block of this reply.
 *
 * A page left open across a refresh can post ids the new reply does not have;
 * forwarding those would put a quote-less note in front of the model.
 */
export function sanitizeNotes(input: unknown, blocks: readonly Block[]): Record<string, string> {
	const known = new Set<string>();
	for (const block of blocks) {
		if (block.kind !== "heading") known.add(block.id);
	}
	const raw = (input ?? {}) as Record<string, unknown>;
	const notes: Record<string, string> = {};
	for (const [id, value] of Object.entries(raw)) {
		if (!known.has(id)) continue;
		if (typeof value !== "string") continue;
		const text = value.trim();
		if (text === "") continue;
		notes[id] = value;
	}
	return notes;
}

const MAX_DRAFT = 200_000;

export interface StartTalkServerOptions {
	session: TalkSession;
	/** Directory with the built UI. Defaults to the shared review-page assets. */
	assetsDir?: string;
	portStart?: number;
	portAttempts?: number;
	/** Milliseconds between Continue and the port closing. */
	closeDelayMs?: number;
	render?: (block: Pick<Block, "kind" | "text">) => string;
	/** Fired once, as soon as Continue is accepted. */
	onContinue?: (result: {
		notes: Record<string, string>;
		message: string;
		specMode: boolean;
		model?: string;
	}) => void;
	onNotes?: (result: { notes: Record<string, string>; draft: string }) => void;
	/** Shared model picker snapshot captured when this page server starts. */
	modelPicker?: ModelPickerPayload;
	bindHost?: string;
	urlHost?: string;
}

export interface TalkServerHandle {
	url: string;
	port: number;
	token: string;
	close: () => Promise<void>;
	broadcast: (event: string, data: unknown) => void;
	/** False once Continue was accepted or `close()` ran. */
	active: () => boolean;
}

export async function startTalkServer(
	options: StartTalkServerOptions,
): Promise<TalkServerHandle> {
	const assetsDir =
		options.assetsDir ?? fileURLToPath(new URL("../review-page/assets/", import.meta.url));
	const render = options.render ?? renderBlockHtml;
	const closeDelayMs = options.closeDelayMs ?? 1200;
	let closing = false;
	let closed = false;
	let handle: WebServerHandle | undefined;

	const closeHandle = async (): Promise<void> => {
		if (closed) return;
		closed = true;
		closing = true;
		await handle?.close();
	};

	const pickerBase = options.modelPicker;
	const pickerPayload = (): ModelPickerPayload | undefined => {
		if (!pickerBase) return undefined;
		const key =
			options.session.selectedModel !== undefined
				? options.session.selectedModel
				: pickerBase.selected?.key;
		return { ...pickerBase, selected: optionForKey(key) };
	};

	const server = await startWebServer({
		assetsDir,
		portStart: options.portStart ?? 7600,
		portAttempts: options.portAttempts,
		bindHost: options.bindHost ?? bindHost(isWsl()),
		urlHost: options.urlHost ?? urlHost(isWsl()),
		routes: async (ctx) => {
			if (ctx.url.pathname === "/api/state" && ctx.req.method === "GET") {
				const state = buildTalkState(options.session);
				const html = new Map<string, string>();
				for (const block of options.session.blocks) html.set(block.id, render(block));
				const picker = pickerPayload();
				ctx.json({
					...state,
					items: state.items.map((item) => ({ ...item, html: html.get(item.id) ?? "" })),
					...(picker ? { modelPicker: picker } : {}),
				});
				return true;
			}

			if (ctx.url.pathname === "/api/model" && ctx.req.method === "POST") {
				if (closing || options.session.sent) {
					ctx.json({ error: "this review is already closed" }, 409);
					return true;
				}
				const body = (await ctx.readBody()) as { key?: unknown };
				const key = typeof body.key === "string" ? body.key : "";
				const option = pickerBase
					? [...pickerBase.models, ...pickerBase.favorites].find((candidate) => candidate.key === key)
					: undefined;
				if (!option) {
					ctx.json({ error: "model is not available" }, 400);
					return true;
				}
				options.session.selectedModel = option.key;
				ctx.json({ ok: true, selected: option });
				ctx.broadcast("model", { selected: option });
				return true;
			}

			if (ctx.url.pathname === "/api/notes" && ctx.req.method === "POST") {
				if (closing || options.session.sent) {
					ctx.json({ error: "this reply has already been sent" }, 409);
					return true;
				}
				const body = (await ctx.readBody()) as { notes?: unknown; draft?: unknown; specMode?: unknown };
				const notes = sanitizeNotes(body.notes, options.session.blocks);
				const draft = typeof body.draft === "string" ? body.draft.slice(0, MAX_DRAFT) : "";
				if (typeof body.specMode === "boolean") options.session.specMode = body.specMode;
				options.session.notes = notes;
				options.session.draft = draft;
				options.onNotes?.({ notes, draft });
				ctx.json({ ok: true });
				return true;
			}

			if (ctx.url.pathname === "/api/close" && ctx.req.method === "POST") {
				// Manual close is not Continue: leave the snapshot untouched, send no
				// message to the agent, and only stop this page's HTTP server. Reply
				// before closing on the next tick so the page gets the acknowledgement.
				closing = true;
				ctx.json({ ok: true });
				setTimeout(() => void closeHandle(), 0).unref();
				return true;
			}

			if (ctx.url.pathname === "/api/continue" && ctx.req.method === "POST") {
				if (closing || options.session.sent) {
					ctx.json({ error: "this reply has already been sent" }, 409);
					return true;
				}
				const body = (await ctx.readBody()) as {
					notes?: unknown;
					message?: unknown;
					specMode?: unknown;
				};
				const notes = sanitizeNotes(body.notes, options.session.blocks);
				const message = typeof body.message === "string" ? body.message.slice(0, MAX_DRAFT) : "";
				// A Continue that arrives before the debounced toggle save still wins.
				const specMode =
					typeof body.specMode === "boolean" ? body.specMode : options.session.specMode;
				options.session.notes = notes;
				options.session.draft = message;
				options.session.specMode = specMode;
				options.session.sent = true;
				closing = true;
				ctx.json({ ok: true });
				ctx.broadcast("sent", { at: new Date().toISOString() });
				const selected = pickerPayload()?.selected?.key;
				options.onContinue?.({
					notes,
					message,
					specMode,
					...(selected ? { model: selected } : {}),
				});
				setTimeout(() => void closeHandle(), closeDelayMs).unref();
				return true;
			}

			return false;
		},
	});
	handle = server;

	return {
		url: server.url,
		port: server.port,
		token: server.token,
		close: closeHandle,
		broadcast: server.broadcast,
		active: () => !closing && !closed,
	};
}
