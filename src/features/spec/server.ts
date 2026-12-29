/**
 * spec server — the review UI, served from inside the pi process.
 *
 * Shape of the contract:
 *   - one revision is reviewed at a time; the page pulls `/api/state` and then
 *     follows `/api/events` (SSE) for new revisions and annotations;
 *   - the browser posts annotations and the decision; both land in the store,
 *     and the decision resolves a promise the extension is awaiting — no IPC,
 *     no unix socket, no second process (the browser can only speak HTTP, and
 *     the server is already in the process that needs the answer);
 *   - on a decision the server broadcasts it, answers the request, and closes
 *     shortly after, so a finished review cannot keep a port open.
 *
 * The HTTP shell (token, Host allowlist, Origin refusal, port walk, static
 * files, SSE) lives in `src/lib/web-review.ts`; this file is the spec-specific
 * routes and payload.
 */
import { fileURLToPath } from "node:url";
import { blockLabel, type Block } from "../review-page/blocks.js";
import { extractHeadings, type Heading } from "../review-page/headings.js";
import type { BlockStatus, DiffEntry } from "./diff.js";
import type { Annotation, BlockAnnotations } from "./feedback.js";
import {
	latestVersion,
	recordSpecDecision,
	setSpecAnnotations,
	type SpecAnnotations,
	type SpecSession,
} from "./store.js";
import { bindHost, isWsl, urlHost } from "../../lib/opener.js";
import { startWebServer, type WebServerHandle } from "../../lib/web-review.js";
import { optionForKey, type ModelPickerPayload } from "../../lib/web-model-picker.js";
import { renderBlockHtml } from "../review-page/render.js";

export interface SpecStateItem {
	status: BlockStatus;
	id: string;
	prevId?: string;
	/** Rendered HTML of the block (escaped markdown subset). */
	html: string;
	/** First line, for the feedback text and the collapsed rail. */
	label: string;
}

export interface SpecStatePayload {
	mode: "spec";
	slug: string;
	version: number;
	totalVersions: number;
	at: string;
	source?: string;
	items: SpecStateItem[];
	annotations: SpecAnnotations;
	decision?: { action: "approve" | "deny"; at: string };
	decided: boolean;
	/** Earlier revisions, newest first — the history drawer. */
	history: Array<{ n: number; at: string; changed: number }>;
	/** Outline entries over the revision being viewed (shared with talk mode). */
	headings: Heading[];
	modelPicker?: ModelPickerPayload;
}

/** Compose what the page renders: blocks of one revision, tagged with their diff status. */
export function buildSpecState(session: SpecSession, versionNumber?: number): SpecStatePayload {
	const version =
		versionNumber === undefined
			? latestVersion(session)
			: session.versions.find((candidate) => candidate.n === versionNumber);
	if (!version) throw new Error(`no spec revision ${versionNumber} in ${session.dir}`);
	const previous = session.versions.find((candidate) => candidate.n === version.n - 1);

	const byId = new Map<string, Block>(version.blocks.map((block) => [block.id, block]));
	const previousById = new Map<string, Block>(
		(previous?.blocks ?? []).map((block) => [block.id, block]),
	);
	// A first revision has nothing to diff against: no badges, not "all added".
	const entries: DiffEntry[] =
		version.diff.length > 0
			? version.diff
			: version.blocks.map((block) => ({ status: "unchanged" as const, id: block.id }));

	const items: SpecStateItem[] = [];
	for (const entry of entries) {
		const current = byId.get(entry.id);
		const source = current ?? previousById.get(entry.id);
		if (!source) continue;
		items.push({
			status: entry.status,
			id: entry.id,
			prevId: entry.prevId,
			html: "",
			label: blockLabel(source),
		});
	}

	return {
		mode: "spec",
		slug: session.slug,
		version: version.n,
		totalVersions: latestVersion(session).n,
		at: version.at,
		source: version.source,
		items,
		annotations: version.annotations,
		decision: version.decision,
		decided: version.decision !== undefined,
		history: session.versions
			.map((candidate) => ({
				n: candidate.n,
				at: candidate.at,
				changed: candidate.diff.filter((entry) => entry.status !== "unchanged").length,
			}))
			.sort((a, b) => b.n - a.n),
		// Outline entries follow the revision being viewed, so "View a previous
		// version" moves the table of contents with it.
		headings: extractHeadings(version.blocks),
	};
}

export interface StartSpecServerOptions {
	session: SpecSession;
	/** Directory with the built UI. Defaults to `./assets/` next to this module. */
	assetsDir?: string;
	portStart?: number;
	portAttempts?: number;
	/** Milliseconds between "decision received" and the port closing. */
	closeDelayMs?: number;
	/** Render a block to HTML (injected so tests can skip the renderer). */
	render?: (block: Pick<Block, "kind" | "text">) => string;
	onDecision?: (decision: { action: "approve" | "deny"; version: number; model?: string }) => void;
	onAnnotations?: (annotations: SpecAnnotations, version: number) => void;
	/** Shared model picker snapshot captured when this page server starts. */
	modelPicker?: ModelPickerPayload;
	/** Overridable for tests: bind address and host used in the URL. */
	bindHost?: string;
	urlHost?: string;
}

export interface SpecServerHandle {
	url: string;
	port: number;
	token: string;
	close: () => Promise<void>;
	broadcast: (event: string, data: unknown) => void;
	/**
	 * False once a decision has been accepted (the port closes shortly after) or
	 * after `close()`. Callers must start a new server instead of broadcasting
	 * into a handle whose socket is gone — the old page cannot come back.
	 */
	active: () => boolean;
}

function isVerdict(value: unknown): value is Annotation["verdict"] {
	return value === "change" || value === "suggest" || value === "question";
}

/** Normalize whatever the page sent into the store's annotation shape. */
export function normalizeAnnotations(input: unknown): SpecAnnotations {
	const raw = (input ?? {}) as { global?: unknown; blocks?: unknown };
	const toAnnotation = (value: unknown): Annotation | undefined => {
		const candidate = value as { verdict?: unknown; comment?: unknown };
		const comment = typeof candidate?.comment === "string" ? candidate.comment : "";
		const verdict = isVerdict(candidate?.verdict) ? candidate.verdict : undefined;
		if (!verdict || comment.trim() === "") return undefined;
		return { verdict, comment };
	};
	const global = Array.isArray(raw.global)
		? raw.global.map(toAnnotation).filter((value): value is Annotation => value !== undefined)
		: [];
	const blocks: BlockAnnotations[] = Array.isArray(raw.blocks)
		? raw.blocks
				.map((value) => {
					const group = value as { blockId?: unknown; annotations?: unknown };
					const blockId = typeof group?.blockId === "string" ? group.blockId : "";
					const annotations = Array.isArray(group?.annotations)
						? group.annotations
								.map(toAnnotation)
								.filter((item): item is Annotation => item !== undefined)
						: [];
					return { blockId, annotations };
				})
				.filter((group) => group.blockId !== "" && group.annotations.length > 0)
		: [];
	return { global, blocks };
}

export async function startSpecServer(options: StartSpecServerOptions): Promise<SpecServerHandle> {
	const assetsDir = options.assetsDir ?? fileURLToPath(new URL("../review-page/assets/", import.meta.url));
	const render = options.render ?? renderBlockHtml;
	const closeDelayMs = options.closeDelayMs ?? 1500;
	let closing = false;
	let closed = false;
	let handle: WebServerHandle | undefined;

	/** Idempotent: a decision, `/ask-spec off` and process teardown may all call it. */
	const closeHandle = async (): Promise<void> => {
		if (closed) return;
		closed = true;
		closing = true;
		await handle?.close();
	};

	const pickerBase = options.modelPicker;
	let selectedKey = pickerBase?.selected?.key;
	const pickerPayload = (): ModelPickerPayload | undefined => {
		if (!pickerBase) return undefined;
		return { ...pickerBase, selected: optionForKey(selectedKey) };
	};

	const server = await startWebServer({
		assetsDir,
		portStart: options.portStart,
		portAttempts: options.portAttempts,
		bindHost: options.bindHost ?? bindHost(isWsl()),
		urlHost: options.urlHost ?? urlHost(isWsl()),
		routes: async (ctx) => {
			if (ctx.url.pathname === "/api/state" && ctx.req.method === "GET") {
				const versionParam = ctx.url.searchParams.get("version");
				const state = buildSpecState(
					options.session,
					versionParam ? Number(versionParam) : undefined,
				);
				const version = options.session.versions.find(
					(candidate) => candidate.n === state.version,
				);
				const htmlById = new Map<string, string>();
				for (const block of version?.blocks ?? []) htmlById.set(block.id, render(block));
				const previous = options.session.versions.find(
					(candidate) => candidate.n === state.version - 1,
				);
				for (const block of previous?.blocks ?? []) {
					if (!htmlById.has(block.id)) htmlById.set(block.id, render(block));
				}
				const picker = pickerPayload();
				ctx.json({
					...state,
					items: state.items.map((item) => ({ ...item, html: htmlById.get(item.id) ?? "" })),
					...(picker ? { modelPicker: picker } : {}),
				});
				return true;
			}

			if (ctx.url.pathname === "/api/model" && ctx.req.method === "POST") {
				if (closing) {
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
				selectedKey = option.key;
				ctx.json({ ok: true, selected: option });
				ctx.broadcast("model", { selected: option });
				return true;
			}

			if (ctx.url.pathname === "/api/annotate" && ctx.req.method === "POST") {
				const body = (await ctx.readBody()) as { version?: number; annotations?: unknown };
				const annotations = normalizeAnnotations(body.annotations);
				const version = body.version ?? latestVersion(options.session).n;
				if (version !== latestVersion(options.session).n || closing) {
					ctx.json({ error: "only the latest undecided revision can be annotated" }, 409);
					return true;
				}
				setSpecAnnotations(options.session, version, annotations);
				options.onAnnotations?.(annotations, version);
				ctx.broadcast("annotations", { version, annotations });
				ctx.json({ ok: true, version });
				return true;
			}

			if (ctx.url.pathname === "/api/close" && ctx.req.method === "POST") {
				// Manual close is deliberately NOT a decision: no message, no approval,
				// no revision change. It only stops this review's HTTP server. Reply to
				// the page first; closing on the next tick lets the response flush.
				closing = true;
				ctx.json({ ok: true });
				setTimeout(() => void closeHandle(), 0).unref();
				return true;
			}

			if (ctx.url.pathname === "/api/decide" && ctx.req.method === "POST") {
				const body = (await ctx.readBody()) as { action?: unknown; version?: number };
				const action =
					body.action === "approve" || body.action === "deny" ? body.action : undefined;
				if (!action) {
					ctx.json({ error: "action must be approve or deny" }, 400);
					return true;
				}
				const version = body.version ?? latestVersion(options.session).n;
				const current = options.session.versions.find(
					(candidate) => candidate.n === version,
				);
				if (
					version !== latestVersion(options.session).n ||
					closing ||
					current?.decision !== undefined
				) {
					// A second producer must not claim an outcome that will not be
					// delivered (the first decision already owns the message).
					ctx.json(
						{ error: "this revision has already been decided or is not latest" },
						409,
					);
					return true;
				}
				recordSpecDecision(options.session, version, action);
				ctx.json({ ok: true, action, version });
				ctx.broadcast("decided", { action, version });
				if (!closing) {
					const selected = pickerPayload()?.selected?.key;
					closing = true;
					setTimeout(() => {
						options.onDecision?.({ action, version, ...(selected ? { model: selected } : {}) });
						void closeHandle();
					}, closeDelayMs).unref();
				}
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
