/**
 * Typed access to the UAT server.
 *
 * Same contract as the review pages: the token comes from the URL the extension
 * opened, every API call echoes it, and SSE is how the page learns that
 * something changed (including changes written by another pi session).
 *
 * `reject` saves a draft note; `send` saves the note and delivers that one
 * item to the agent immediately, keeping the page open. `exit` is terminal:
 * the server replies first and closes on the next tick.
 */
export interface UatItem {
	id: string;
	title: string;
	summary: string;
	steps: string[];
	edge: string[];
	skip?: string;
	spec?: string;
	area?: string;
	batch?: string;
	reports: string[];
	createdAt: string;
	checkedAt?: string;
	reopened: boolean;
	missingReports: string[];
	rejectedAt?: string;
	rejectNote?: string;
	deliveredAt?: string;
}

export interface PendingRecord {
	id: string;
	title: string;
	at?: string;
	behavior?: string;
	hint?: string;
	area?: string;
	/** A `candidate` event supplied a behaviour sentence. */
	hasBehavior: boolean;
}

export interface RetiredRecord {
	id: string;
	title: string;
	reason: "none" | "dropped";
	at?: string;
}

export interface UatCounts {
	items: number;
	open: number;
	sentBack: number;
	checked: number;
	pending: number;
	pendingNew: number;
	pendingLegacy: number;
	retired: number;
	totalRecords: number;
}

export interface UatFeature {
	text: string;
	area?: string;
	/** Highlights inside the row; empty for lists written before details existed. */
	details: string[];
	items: string[];
	records: number;
}

export interface UatRound {
	batch?: string;
	/** When the winning `features` event was written. */
	at?: string;
	features: UatFeature[];
	counts: { features: number; details: number; items: number; records: number; verified: number };
}

export interface ChangelogEntry {
	zh: string;
	en: string;
	reports: string[];
}

export interface ChangelogFiles {
	dev: { path: string; exists: boolean; entries: string[] };
	main: {
		path: string;
		exists: boolean;
		unreleased: { exists: boolean; entries: string[] };
		versions: Array<{ version: string; heading: string; entries: string[] }>;
	};
}

export interface UatChangelog {
	files: ChangelogFiles;
	/** Draft entries still visible; entries whose records were written are hidden. */
	draft: ChangelogEntry[];
	/** Timestamp of the latest draft event. */
	generatedAt?: string;
	/** Whether any draft event exists (an empty draft still counts). */
	hasDraft: boolean;
	/** Clustered records not yet written (sent-back items excluded). */
	candidates: number;
}

export interface UatPayload {
	root: string;
	skipped: number;
	items: UatItem[];
	open: UatItem[];
	sentBack: UatItem[];
	review: UatItem[];
	checked: UatItem[];
	pending: PendingRecord[];
	retired: RetiredRecord[];
	batches: Array<{ id: string; at: string; candidates: number }>;
	/** Page language; `en` on a ledger that never set one. */
	lang: "en" | "cn";
	round: UatRound;
	lastEventTs?: string;
	/** True while the main session is running a turn (not a background child). */
	agentBusy?: boolean;
	changelog: UatChangelog;
	counts: UatCounts;
	records: Array<{ id: string; title: string; at?: string }>;
}

/** An HTTP response the server answered; the page can stay open and show it. */
export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code?: string,
	) {
		super(message);
		this.name = "ApiError";
	}
}

const token = new URLSearchParams(window.location.search).get("t") ?? "";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
	const response = await fetch(path, {
		...init,
		headers: {
			...(init.body ? { "content-type": "application/json" } : {}),
			"x-plan-token": token,
			...(init.headers ?? {}),
		},
	});
	if (!response.ok) {
		const text = await response.text();
		let message = `${init.method ?? "GET"} ${path} → HTTP ${response.status}`;
		let code: string | undefined;
		try {
			const parsed = JSON.parse(text) as { error?: unknown; code?: unknown };
			if (typeof parsed.error === "string") message = parsed.error;
			if (typeof parsed.code === "string") code = parsed.code;
		} catch {
			// A non-JSON error body keeps the status-based message.
		}
		throw new ApiError(message, response.status, code);
	}
	return (await response.json()) as T;
}

/** Terminal requests must not strand the tab when the host is unreachable. */
function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 3_000);
	return run(controller.signal).finally(() => clearTimeout(timer));
}

export function fetchState(): Promise<UatPayload> {
	return request<UatPayload>("/api/state");
}

export async function toggle(item: string, checked: boolean): Promise<UatPayload> {
	const response = await request<{ ok: boolean; state: UatPayload }>("/api/toggle", {
		method: "POST",
		body: JSON.stringify({ item, checked }),
	});
	return response.state;
}

export async function reject(item: string, note: string): Promise<UatPayload> {
	const response = await request<{ ok: boolean; state: UatPayload }>("/api/reject", {
		method: "POST",
		body: JSON.stringify({ item, note }),
	});
	return response.state;
}

export async function unreject(item: string): Promise<UatPayload> {
	const response = await request<{ ok: boolean; state: UatPayload }>("/api/unreject", {
		method: "POST",
		body: JSON.stringify({ item }),
	});
	return response.state;
}

export async function send(item: string, note: string): Promise<UatPayload> {
	const response = await request<{ ok: boolean; state: UatPayload }>("/api/send", {
		method: "POST",
		body: JSON.stringify({ item, note }),
	});
	return response.state;
}

export function exitUat(): Promise<{ ok: true }> {
	return withTimeout((signal) => request<{ ok: true }>("/api/exit", { method: "POST", signal }));
}

export function fetchReport(id: string): Promise<{ id: string; text: string }> {
	return request<{ id: string; text: string }>(`/api/report?id=${encodeURIComponent(id)}`);
}

/** Persist the page language; the response carries the whole derived state. */
export async function setLang(lang: "en" | "cn"): Promise<UatPayload> {
	const response = await request<{ ok: boolean; state: UatPayload }>("/api/lang", {
		method: "POST",
		body: JSON.stringify({ lang }),
	});
	return response.state;
}

/** Ask the agent to rewrite the round summary; the page updates over SSE. */
export function regenerateRound(): Promise<{ ok: true }> {
	return request<{ ok: true }>("/api/regenerate", { method: "POST", body: "{}" });
}

/** Ask the agent to draft changelog entries; the page updates over SSE. */
export function generateChangelog(): Promise<{ ok: true }> {
	return request<{ ok: true }>("/api/changelog/generate", { method: "POST", body: "{}" });
}

/** Append the selected draft entries to the target file; returns the new state. */
export async function writeChangelog(
	target: "unreleased" | "version",
	version: string | undefined,
	entries: ChangelogEntry[],
): Promise<UatPayload> {
	const response = await request<{ ok: boolean; state: UatPayload }>("/api/changelog/write", {
		method: "POST",
		body: JSON.stringify({
			target,
			...(version === undefined ? {} : { version }),
			entries,
		}),
	});
	return response.state;
}

export function subscribe(
	onState: () => void,
	onError: () => void,
	onStatus?: (connected: boolean) => void,
	onClosed?: (reason: string) => void,
): () => void {
	const source = new EventSource(`/api/events?t=${encodeURIComponent(token)}`);
	source.addEventListener("state", () => onState());
	source.addEventListener("closed", (event) => {
		let reason = "closed";
		try {
			const parsed = JSON.parse((event as MessageEvent).data) as { reason?: unknown };
			if (typeof parsed.reason === "string") reason = parsed.reason;
		} catch {
			// A malformed close reason is still a close.
		}
		onClosed?.(reason);
	});
	source.onopen = () => onStatus?.(true);
	source.onerror = () => {
		onStatus?.(false);
		onError();
	};
	return () => source.close();
}
