/**
 * UAT feature — the acceptance ledger.
 *
 * `ledger.jsonl` is the only place where acceptance decisions live. It is an
 * append-only event stream, not a document to be rewritten:
 *
 *   - toggling a checkbox appends one line — there is no "submit", and closing
 *     the page cannot lose a decision that was already taken;
 *   - two sessions (or two branches) can append at the same time without
 *     clobbering each other; readers deduplicate by event `id`;
 *   - everything the page shows is derived from the stream, so the display can
 *     never drift from the record of what the operator actually did.
 *
 * Derivation is a pure function over (records on disk, events). That is
 * deliberate: the fallback index is the directory itself, so a project that
 * never called `record_change` still gets a correct (if less informative)
 * acceptance queue.
 */
import { join } from "node:path";
import {
	appendLedgerLine,
	newLedgerEventId,
	parseLedgerLines,
	readLedgerLines,
} from "../../lib/event-ledger.js";
import type { RecordEntry } from "./records.js";
import {
	MAX_CHANGELOG_ENTRIES,
	MAX_CHANGELOG_LINE_CHARS,
	MAX_FEATURE_CHARS,
	MAX_FEATURE_DETAILS,
	MAX_FEATURE_DETAIL_CHARS,
	MAX_FEATURES_PER_ROUND,
} from "./constants.js";
import { DEFAULT_UAT_LANG, isUatLang, type UatLang } from "./language.js";

export const LEDGER_VERSION = 1;

interface BaseEvent {
	readonly v: number;
	readonly id: string;
	readonly ts: string;
}

export interface CandidateEvent extends BaseEvent {
	readonly type: "candidate";
	/** Change-record id (file name without `.md`). */
	readonly report: string;
	readonly title: string;
	readonly behavior: string;
	readonly hint?: string;
	readonly area?: string;
	readonly files?: string[];
	readonly spec?: string;
}

export interface BatchEvent extends BaseEvent {
	readonly type: "batch";
	readonly batch: string;
	readonly candidates: number;
	readonly since?: string;
}

export interface ItemEvent extends BaseEvent {
	readonly type: "item";
	readonly item: string;
	readonly batch?: string;
	readonly title: string;
	readonly summary: string;
	readonly steps?: string[];
	readonly edge?: string[];
	/** "What not to worry about" — internals that changed without user impact. */
	readonly skip?: string;
	readonly reports: string[];
	readonly spec?: string;
	readonly area?: string;
}

export interface LinkEvent extends BaseEvent {
	readonly type: "link";
	readonly item: string;
	readonly reports: string[];
	readonly reason?: string;
}

export interface CheckEvent extends BaseEvent {
	readonly type: "check" | "uncheck";
	readonly item: string;
	readonly reason?: string;
}

export interface AmendEvent extends BaseEvent {
	readonly type: "amend";
	readonly item: string;
	readonly title?: string;
	readonly summary?: string;
	readonly steps?: string[];
	readonly edge?: string[];
	readonly skip?: string;
	readonly spec?: string;
}

export interface MergeEvent extends BaseEvent {
	readonly type: "merge";
	/** Surviving item. */
	readonly item: string;
	readonly sources: string[];
}

export interface DropEvent extends BaseEvent {
	readonly type: "drop";
	/** Item to retire. Optional: a drop may retire records without an item. */
	readonly item?: string;
	/** Records retired directly (no item is created for them). */
	readonly reports?: string[];
	readonly reason?: string;
}

/** The operator sent an item back with a remediation note (page-only writer). */
export interface RejectEvent extends BaseEvent {
	readonly type: "reject";
	readonly item: string;
	/** May be empty while the note is being typed; Continue refuses empty notes. */
	readonly note: string;
}

/** The operator withdrew a send-back (page-only writer). */
export interface UnrejectEvent extends BaseEvent {
	readonly type: "unreject";
	readonly item: string;
}

/** One Continue delivery: which rejected notes reached the agent (page-only writer). */
export interface SendEvent extends BaseEvent {
	readonly type: "send";
	readonly items: string[];
}

/** The operator chose the page language (page switch or `/ask-uat --lang`; latest wins). */
export interface LangEvent extends BaseEvent {
	readonly type: "lang";
	readonly lang: UatLang;
}

/** One row of the round summary as the model wrote it. */
export interface FeaturePayload {
	/** Short module headline; legacy events may contain a longer sentence. */
	readonly text: string;
	readonly area?: string;
	/** Highlights inside the row; omitted by older events, which render flat. */
	readonly details?: readonly string[];
	readonly items?: readonly string[];
}

/** The whole `Shipped this round` list; a regeneration appends a new event.
 * An empty list is valid: it is how `/ask-uat --clean` wipes the tab. */
export interface FeaturesEvent extends BaseEvent {
	readonly type: "features";
	/** Clustering batch this list describes. */
	readonly batch?: string;
	readonly features: readonly FeaturePayload[];
}

/** One bilingual changelog entry: Chinese top-level line + English sub-line. */
export interface ChangelogEntryPayload {
	readonly zh: string;
	readonly en: string;
	/** Change-record ids this entry covers. */
	readonly reports: readonly string[];
}

/** The Changelog tab's draft: written by `uat_changelog`, latest event wins.
 * An empty list is valid: it records "nothing to write" so the page stops
 * auto-generating on every open. */
export interface ChangelogEvent extends BaseEvent {
	readonly type: "changelog";
	readonly entries: readonly ChangelogEntryPayload[];
}

/** One confirmed write: which entries went to which file and target. */
export interface ChangelogWriteEvent extends BaseEvent {
	readonly type: "changelog-write";
	readonly target: "unreleased" | "version";
	readonly version?: string;
	readonly file: string;
	readonly entries: readonly ChangelogEntryPayload[];
}

export type UatEvent =
	| CandidateEvent	| BatchEvent
	| ItemEvent
	| LinkEvent
	| CheckEvent
	| AmendEvent
	| MergeEvent
	| DropEvent
	| RejectEvent
	| UnrejectEvent
	| SendEvent
	| LangEvent
	| FeaturesEvent
	| ChangelogEvent
	| ChangelogWriteEvent;

export interface UatItemView {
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
	/** Last time evidence was attached (item/link event), not just record time. */
	evidenceUpdatedAt: string;
	checkedAt?: string;
	/** Evidence newer than the last tick (minute-aligned): counts as unchecked. */
	reopened: boolean;
	/** The operator sent this item back; it stays in the queue until accepted. */
	rejectedAt?: string;
	/** Latest remediation note from the operator (may be empty while typing). */
	rejectNote?: string;
	/** Last Continue that delivered this rejection (cleared by a newer reject). */
	deliveredAt?: string;
	dropped?: string;
	mergedInto?: string;
	/** Evidence ids that no longer exist on disk (the record was renamed/deleted). */
	missingReports: string[];
}

export interface PendingCandidate extends RecordEntry {
	behavior?: string;
	hint?: string;
	area?: string;
	spec?: string;
	files?: string[];
	/**
	 * True when a `candidate` event supplied a behaviour sentence.
	 *
	 * Records written before `record_change` existed have no behaviour line, and
	 * clustering them means reading every file by hand. They are kept in the
	 * queue but counted separately (`counts.pendingLegacy`) and only fed to a
	 * clustering run on explicit `/ask-uat legacy`.
	 */
	hasBehavior: boolean;
}

/** One record retired without an item: a `none:` hint or an explicit drop. */
export interface RetiredRecord {
	id: string;
	title: string;
	reason: "none" | "dropped";
	at?: string;
}

export interface UatBatchView {
	id: string;
	at: string;
	candidates: number;
}

/** One row of the round summary, resolved against the live items it cites. */
export interface UatFeatureView {
	text: string;
	area?: string;
	/** Highlights inside the row; empty for legacy rows written before details existed. */
	details: string[];
	/** Live item ids only; unknown, dropped or merged ids are removed on derive. */
	items: string[];
	/** Distinct change records behind those items. */
	records: number;
}

/** What the `Changelog` tab derives from the ledger (files are read by the server). */
export interface UatChangelogView {
	/** Draft entries still visible: entries whose every report is already written are hidden. */
	draft: ChangelogEntryPayload[];
	/** Timestamp of the latest `changelog` event, when one exists. */
	generatedAt?: string;
	/** Whether a draft event exists at all (even an empty one): stops auto-generation. */
	hasDraft: boolean;
	/** Record ids already written to a changelog from this page (write ledger). */
	written: string[];
	/**
	 * Records attached to live, non-sent-back items that are not written yet.
	 * Sent-back items are excluded on purpose: their rework is not finished.
	 */
	candidates: string[];
}

/** What the `Shipped this round` tab shows. */
export interface UatRoundView {
	batch?: string;
	/** Timestamp of the `features` event that won (latest wins). */
	at?: string;
	features: UatFeatureView[];
	counts: { features: number; details: number; items: number; records: number; verified: number };
}

export interface UatState {
items: UatItemView[];
/** Items that still need the operator (never checked, never rejected, or reopened). */
open: UatItemView[];
/** Items the operator sent back; they need the agent's rework, not a tick. */
sentBack: UatItemView[];
/** open + sentBack, merged in evidence order: what the page lists for review. */
review: UatItemView[];
checked: UatItemView[];
pending: PendingCandidate[];
/** Records retired in place (none: hint, or a drop that named no item). */
retired: RetiredRecord[];
batches: UatBatchView[];
/** Page language; `en` until a `lang` event says otherwise. */
lang: UatLang;
/** The latest generated round summary, if any. */
round: UatRoundView;
/** The Changelog tab's draft and write ledger. */
changelog: UatChangelogView;
lastEventTs?: string;
counts: {
items: number;
open: number;
sentBack: number;
checked: number;
pending: number;
/** Pending records that carry a behaviour sentence (the default queue). */
pendingNew: number;
/** Pending records that exist only as files (need `/ask-uat legacy`). */
pendingLegacy: number;
retired: number;
totalRecords: number;
};
}

/** `<root>/.agents/uat/ledger.jsonl` */
export function ledgerPath(root: string): string {
	return join(root, ".agents/uat/ledger.jsonl");
}

/** Monotonic-enough id: time plus 6 random base36 chars. */
export function newEventId(now: Date = new Date()): string {
	return newLedgerEventId(now);
}

/**
 * Append one event. The line boundary is repaired by the shared ledger helper:
 * an interrupted write must not glue two JSON objects into one line, which
 * would silently drop both on read.
 */
export function appendEvent(file: string, event: UatEvent): void {
	appendLedgerLine(file, event);
}

/** One entry of a `changelog` / `changelog-write` event, validated. */
function isChangelogEntry(value: unknown): value is ChangelogEntryPayload {
	if (!value || typeof value !== "object") return false;
	const entry = value as Record<string, unknown>;
	if (typeof entry.zh !== "string" || typeof entry.en !== "string") return false;
	const zh = entry.zh.trim();
	const en = entry.en.trim();
	if (zh === "" || en === "") return false;
	if (zh.length > MAX_CHANGELOG_LINE_CHARS || en.length > MAX_CHANGELOG_LINE_CHARS) return false;
	if (/[\r\n]/.test(zh) || /[\r\n]/.test(en)) return false;
	if (!Array.isArray(entry.reports) || entry.reports.length === 0) return false;
	return entry.reports.every((id) => typeof id === "string" && id.trim() !== "");
}

/** Parse the stream, skipping malformed lines and duplicate ids. */
export function parseEvents(raw: string): { events: UatEvent[]; skipped: number } {
	return parseLedgerLines(raw, isEvent);
}

function isEvent(value: unknown): value is UatEvent {
	if (!value || typeof value !== "object") return false;
	const event = value as Record<string, unknown>;
	if (typeof event.id !== "string" || typeof event.ts !== "string") return false;
	if (typeof event.v !== "number") return false;
	const string = (input: unknown): boolean => typeof input === "string";
	const strings = (input: unknown): boolean =>
		Array.isArray(input) && input.every((entry) => typeof entry === "string");
		const optionalString = (input: unknown): boolean => input === undefined || string(input);
	const optionalStrings = (input: unknown): boolean => input === undefined || strings(input);
	const optionalFeatureDetails = (input: unknown): boolean =>
		input === undefined ||
		(Array.isArray(input) &&
			input.length <= MAX_FEATURE_DETAILS &&
			input.every(
				(entry) =>
					typeof entry === "string" &&
					entry.trim() !== "" &&
					entry.trim().length <= MAX_FEATURE_DETAIL_CHARS,
			));

	switch (event.type) {
		case "candidate":
			return (
				string(event.report) &&
				string(event.title) &&
				string(event.behavior) &&
				optionalString(event.hint) &&
				optionalString(event.area) &&
				optionalStrings(event.files) &&
				optionalString(event.spec)
			);
		case "batch":
			return string(event.batch) && typeof event.candidates === "number";
		case "item":
			return (
				string(event.item) &&
				string(event.title) &&
				string(event.summary) &&
				strings(event.reports) &&
				optionalStrings(event.steps) &&
				optionalStrings(event.edge) &&
				optionalString(event.skip) &&
				optionalString(event.spec) &&
				optionalString(event.area) &&
				optionalString(event.batch)
			);
		case "link":
			return string(event.item) && strings(event.reports);
		case "check":
		case "uncheck":
			return string(event.item) && optionalString(event.reason);
		case "reject":
			return string(event.item) && string(event.note);
		case "unreject":
			return string(event.item);
		case "send":
			return strings(event.items);
		case "lang":
			return isUatLang(event.lang);
		case "changelog":
			return (
				Array.isArray(event.entries) &&
				event.entries.length <= MAX_CHANGELOG_ENTRIES &&
				event.entries.every(isChangelogEntry)
			);
		case "changelog-write": {
			if (event.target !== "unreleased" && event.target !== "version") return false;
			if (typeof event.file !== "string" || event.file === "") return false;
			if (!optionalString(event.version)) return false;
			if (event.target === "version" && typeof event.version !== "string") return false;
			return (
				Array.isArray(event.entries) &&
				event.entries.length <= MAX_CHANGELOG_ENTRIES &&
				event.entries.every(isChangelogEntry)
			);
		}
		case "features": {
			if (!optionalString(event.batch)) return false;
			const features = event.features;
			if (
				!Array.isArray(features) ||
				features.length > MAX_FEATURES_PER_ROUND
			) {
				return false;
			}
			return features.every((entry) => {
				if (!entry || typeof entry !== "object") return false;
				const feature = entry as Record<string, unknown>;
				return (
					typeof feature.text === "string" &&
					feature.text.trim() !== "" &&
					feature.text.trim().length <= MAX_FEATURE_CHARS &&
					optionalString(feature.area) &&
					optionalFeatureDetails(feature.details) &&
					optionalStrings(feature.items)
				);
			});
		}
		case "amend":
			return (
				string(event.item) &&
				optionalString(event.title) &&
				optionalString(event.summary) &&
				optionalStrings(event.steps) &&
				optionalStrings(event.edge) &&
				optionalString(event.skip) &&
				optionalString(event.spec)
			);
		case "merge":
			return string(event.item) && strings(event.sources);
		case "drop": {
			if (
				!optionalString(event.item) ||
				!optionalStrings(event.reports) ||
				!optionalString(event.reason)
			) {
				return false;
			}
			const hasItem = typeof event.item === "string" && event.item !== "";
			const hasReports = Array.isArray(event.reports) && event.reports.length > 0;
			return hasItem || hasReports;
		}
		default:
			return false;
	}
}

export function readEvents(file: string): { events: UatEvent[]; skipped: number } {
	return readLedgerLines(file, isEvent);
}

/** Latest candidate metadata per report id (last write wins). */
function candidateByReport(events: readonly UatEvent[]): Map<string, CandidateEvent> {
	const map = new Map<string, CandidateEvent>();
	for (const event of events) {
		if (event.type === "candidate") map.set(event.report, event);
	}
	return map;
}

/**
 * Derive everything the page needs. Pure: same inputs, same output.
 */
export function deriveState(
	records: readonly RecordEntry[],
	events: readonly UatEvent[],
): UatState {
	const items = new Map<string, UatItemView>();
	const batches: UatBatchView[] = [];
	const byId = new Map(records.map((record) => [record.id, record]));
	/** Records retired without an item, and why (drop wins over a none: hint). */
	const retired = new Map<string, "none" | "dropped">();
	let lang: UatLang = DEFAULT_UAT_LANG;
	/** Latest `features` event wins: a regeneration replaces the list wholesale. */
	let featuresEvent: FeaturesEvent | undefined;
	/** Latest `changelog` draft wins; every `changelog-write` accumulates into the written set. */
	let changelogEvent: ChangelogEvent | undefined;
	const written = new Set<string>();

	const ensure = (id: string, ts: string): UatItemView => {
		const existing = items.get(id);
		if (existing) return existing;
		const created: UatItemView = {
			id,
			title: id,
			summary: "",
			steps: [],
			edge: [],
			reports: [],
			createdAt: ts,
			evidenceUpdatedAt: ts,
			reopened: false,
			missingReports: [],
		};
		items.set(id, created);
		return created;
	};

	for (const event of events) {
		switch (event.type) {
			case "batch":
				batches.push({ id: event.batch, at: event.ts, candidates: event.candidates });
				break;
			case "item": {
				const item = ensure(event.item, event.ts);
				item.title = event.title;
				item.summary = event.summary;
				item.steps = event.steps ?? [];
				item.edge = event.edge ?? [];
				item.skip = event.skip;
				item.reports = unique([...item.reports, ...event.reports]);
				item.batch = event.batch ?? item.batch;
				item.spec = event.spec ?? item.spec;
				item.area = event.area ?? item.area;
				item.createdAt = event.ts;
				item.evidenceUpdatedAt = event.ts;
				break;
			}
			case "amend": {
				const item = ensure(event.item, event.ts);
				if (event.title !== undefined) item.title = event.title;
				if (event.summary !== undefined) item.summary = event.summary;
				if (event.steps !== undefined) item.steps = event.steps;
				if (event.edge !== undefined) item.edge = event.edge;
				if (event.skip !== undefined) item.skip = event.skip;
				if (event.spec !== undefined) item.spec = event.spec;
				break;
			}
			case "link": {
				const item = ensure(event.item, event.ts);
				item.reports = unique([...item.reports, ...event.reports]);
				item.evidenceUpdatedAt = event.ts;
				break;
			}
			case "merge": {
				const target = ensure(event.item, event.ts);
				for (const source of event.sources) {
					const sourceItem = items.get(source);
					if (!sourceItem || sourceItem.id === target.id) continue;
					target.reports = unique([...target.reports, ...sourceItem.reports]);
					// Merging an unchecked duplicate into an accepted item must not
					// silently accept the source's evidence. When both were accepted,
					// retain the earlier tick so newer evidence still reopens it.
					if (sourceItem.checkedAt === undefined) {
						target.checkedAt = undefined;
					} else if (target.checkedAt !== undefined) {
						target.checkedAt =
							sourceItem.checkedAt < target.checkedAt
								? sourceItem.checkedAt
								: target.checkedAt;
					}
					// A rejection is a rework request: merging its item into a target
					// that has not been accepted must not silently drop it. The newest
					// rejection wins; delivery is per item, so it is cleared.
					if (
						target.checkedAt === undefined &&
						sourceItem.rejectedAt !== undefined &&
						(target.rejectedAt === undefined ||
							sourceItem.rejectedAt > target.rejectedAt)
					) {
						target.rejectedAt = sourceItem.rejectedAt;
						target.rejectNote = sourceItem.rejectNote;
						target.deliveredAt = undefined;
					}
					sourceItem.mergedInto = target.id;
				}
				break;
			}
			case "check": {
				const item = ensure(event.item, event.ts);
				item.checkedAt = event.ts;
				item.rejectedAt = undefined;
				item.rejectNote = undefined;
				item.deliveredAt = undefined;
				break;
			}
			case "uncheck": {
				const item = ensure(event.item, event.ts);
				item.checkedAt = undefined;
				break;
			}
			case "reject": {
				const item = ensure(event.item, event.ts);
				item.rejectedAt = event.ts;
				item.rejectNote = event.note;
				item.checkedAt = undefined;
				item.deliveredAt = undefined;
				break;
			}
			case "unreject": {
				const item = ensure(event.item, event.ts);
				item.rejectedAt = undefined;
				item.rejectNote = undefined;
				item.deliveredAt = undefined;
				break;
			}
			case "send": {
				for (const id of event.items) {
					const item = items.get(id);
					if (!item || item.rejectedAt === undefined) continue;
					item.deliveredAt = event.ts;
				}
				break;
			}
			case "drop": {
				if (event.item !== undefined && event.item !== "") {
					const item = ensure(event.item, event.ts);
					item.dropped = event.reason ?? "dropped";
				}
				for (const report of event.reports ?? []) retired.set(report, "dropped");
				break;
			}
			case "candidate":
				// Metadata only; the queue itself is derived from the records on disk.
				break;
			case "lang":
				lang = event.lang;
				break;
			case "features":
				featuresEvent = event;
				break;
			case "changelog":
				changelogEvent = event;
				break;
			case "changelog-write":
				for (const entry of event.entries) {
					for (const report of entry.reports) written.add(report);
				}
				break;
		}
	}

	const live: UatItemView[] = [];
	for (const item of items.values()) {
		if (item.dropped !== undefined) continue;
		if (item.mergedInto !== undefined) continue;
		// Only the evidence records' own timestamps decide whether an accepted
		// item is out of date. `evidenceUpdatedAt` moves on every `link`, so using
		// it would reopen an item merely because an old record was attached late.
		const newestEvidence = item.reports.reduce(
			(max, report) => Math.max(max, byId.get(report)?.epochMs ?? 0),
			0,
		);
		const checkedMs = Date.parse(item.checkedAt ?? "");
		// Record headers are minute-precision, `check` events are not: round the
		// tick down to its minute so a record written later in that same minute
		// still counts as newer (better a redundant question than a missed one).
		const checkedMinute = Number.isFinite(checkedMs)
			? Math.floor(checkedMs / 60_000) * 60_000
			: 0;
		item.reopened = item.checkedAt !== undefined && newestEvidence >= checkedMinute;
		item.missingReports = item.reports.filter((report) => !byId.has(report));
		live.push(item);
	}

	const referenced = new Set<string>();
	// Dropped items still consume their evidence: otherwise abandoning work
	// would resurrect the same records as fresh acceptance debt on the next run.
	for (const item of items.values()) for (const report of item.reports) referenced.add(report);
	// Records retired without an item leave the queue the same way.
	for (const report of retired.keys()) referenced.add(report);

	const candidates = candidateByReport(events);
	const pending: PendingCandidate[] = [];
	for (const record of records) {
		if (referenced.has(record.id)) continue;
		const candidate = candidates.get(record.id);
		if (candidate?.hint !== undefined && isNoneHint(candidate.hint)) {
			// No user-visible effect was declared at implementation time: keep the
			// record on disk, but out of the acceptance queue.
			retired.set(record.id, "none");
			continue;
		}
		pending.push({
			...record,
			hasBehavior: (candidate?.behavior ?? "").trim() !== "",
			...(candidate
				? {
						behavior: candidate.behavior,
						hint: candidate.hint,
						area: candidate.area,
						spec: candidate.spec,
						files: candidate.files,
					}
				: {}),
		});
	}
	// Newest first, independent of the caller's input order: the page and the
	// clustering work order both read this queue top-down.
	pending.sort((a, b) => b.epochMs - a.epochMs || a.id.localeCompare(b.id));

	const retiredRecords: RetiredRecord[] = [...retired.entries()]
		.map(([id, reason]) => {
			const record = byId.get(id);
			return { id, reason, title: record?.title ?? id, at: record?.at };
		})
		// `at` retains the record's original timezone offset; compare epochs so
		// records written in different zones still sort chronologically.
		.sort(
			(a, b) =>
				(byId.get(b.id)?.epochMs ?? 0) - (byId.get(a.id)?.epochMs ?? 0) ||
				a.id.localeCompare(b.id),
		);

	const byEvidence = (a: UatItemView, b: UatItemView): number =>
		evidenceEpochOf(b, byId) - evidenceEpochOf(a, byId) || b.createdAt.localeCompare(a.createdAt);
	const open = live
		.filter(
			(item) =>
				item.rejectedAt === undefined &&
				(item.checkedAt === undefined || item.reopened),
		)
		.sort(byEvidence);
	const checked = live
		.filter(
			(item) =>
				item.rejectedAt === undefined &&
				item.checkedAt !== undefined &&
				!item.reopened,
		)
		.sort((a, b) => (b.checkedAt ?? "").localeCompare(a.checkedAt ?? ""));
	// The page lists open and rejected items together, in the same evidence
	// order the open lane has always used: rejecting an item must not make it
	// jump to another section.
	const review = [...open, ...live.filter((item) => item.rejectedAt !== undefined)].sort(
		byEvidence,
	);
	const sentBack = review.filter((item) => item.rejectedAt !== undefined);
	const ordered = [...review, ...checked];
	const round = buildRoundView(featuresEvent, live);
	batches.sort((a, b) => b.at.localeCompare(a.at));

	// Changelog draft: an entry drops off the page once every record it covers
	// has been written; excluded/pending entries stay so another target can be
	// tried later.
	const changelogDraft = (changelogEvent?.entries ?? [])
		.map((entry) => ({ zh: entry.zh, en: entry.en, reports: [...entry.reports] }))
		.filter((entry) => !entry.reports.every((report) => written.has(report)));
	// Candidates: records on live items, minus sent-back items (their rework is
	// not finished) and minus records already written to a changelog.
	const candidateSet = new Set<string>();
	for (const item of live) {
		if (item.rejectedAt !== undefined) continue;
		for (const report of item.reports) {
			if (!written.has(report) && byId.has(report)) candidateSet.add(report);
		}
	}

	return {
		items: ordered,
		open,
		sentBack,
		review,
		checked,
		pending,
		retired: retiredRecords,
		batches,
		lang,
		round,
		changelog: {
			draft: changelogDraft,
			generatedAt: changelogEvent?.ts,
			hasDraft: changelogEvent !== undefined,
			written: [...written].sort((a, b) => a.localeCompare(b)),
			candidates: [...candidateSet].sort((a, b) => a.localeCompare(b)),
		},
		lastEventTs: events.length > 0 ? events[events.length - 1]?.ts : undefined,
		counts: {
			items: ordered.length,
			open: open.length,
			sentBack: sentBack.length,
			checked: checked.length,
			pending: pending.length,
			pendingNew: pending.filter((entry) => entry.hasBehavior).length,
			pendingLegacy: pending.filter((entry) => !entry.hasBehavior).length,
			retired: retiredRecords.length,
			totalRecords: records.length,
		},
	};
}

/** What `/ask-uat --clean` retires: the page's remaining acceptance debt. */
export interface CleanPlan {
	/** Live items the operator has not accepted (open, reopened, or sent back). */
	items: string[];
	/** Records still waiting to be clustered; retired in place, no item is made. */
	reports: string[];
	/** Whether a shipped-list event exists and should be cleared as well. */
	features: boolean;
	/** Whether a changelog draft exists and should be cleared (write ledger stays). */
	changelog: boolean;
}

/**
 * Plan the `--clean` retirement: drop every live item that is not accepted
 * (unchecked, reopened by newer evidence, or sent back for rework), retire the
 * records that were never clustered, and clear the shipped list. Checked items
 * are history and stay; a `drop` event cannot resurrect records, so the queue
 * stays empty on the next run.
 */
export function planClean(state: UatState): CleanPlan {
	return {
		items: state.items
			.filter((item) => item.checkedAt === undefined || item.reopened)
			.map((item) => item.id),
		reports: state.pending.map((entry) => entry.id),
		features: state.round.at !== undefined,
		changelog: state.changelog.hasDraft,
	};
}

/** True when the plan would write nothing (the command can skip the dialog). */
export function cleanPlanIsEmpty(plan: CleanPlan): boolean {
	return (
		plan.items.length === 0 &&
		plan.reports.length === 0 &&
		!plan.features &&
		!plan.changelog
	);
}

/**
 * Items a round summary describes: the batch the `features` event names, or —
 * when the ledger has no batch, or the batch has no live items — everything
 * still on the page.
 */
export function roundItems(
	items: readonly UatItemView[],
	batch?: string,
): UatItemView[] {
	const live = items.filter((item) => item.dropped === undefined && item.mergedInto === undefined);
	const inBatch = batch === undefined ? [] : live.filter((item) => item.batch === batch);
	return inBatch.length > 0 ? inBatch : live;
}

function buildRoundView(
	event: FeaturesEvent | undefined,
	live: readonly UatItemView[],
): UatRoundView {
	const byId = new Map(live.map((item) => [item.id, item]));
	const roundScope = roundItems(live, event?.batch);
	const records = new Set<string>();
	for (const item of roundScope) for (const report of item.reports) records.add(report);

	const features: UatFeatureView[] = (event?.features ?? []).map((feature) => {
		// A dropped/merged/renamed item is no longer on the page: keep the
		// headline, forget the citation, and let the count shrink honestly.
		const linked = unique((feature.items ?? []).map((id) => id.trim()))
			.map((id) => byId.get(id))
			.filter((item): item is UatItemView => item !== undefined);
		const evidence = new Set<string>();
		for (const item of linked) for (const report of item.reports) evidence.add(report);
		return {
			text: feature.text,
			area: feature.area ?? linked[0]?.area,
			details: [...(feature.details ?? [])],
			items: linked.map((item) => item.id),
			records: evidence.size,
		};
	});

	return {
		batch: event?.batch,
		at: event?.ts,
		features,
		counts: {
			features: features.length,
			details: features.reduce((sum, feature) => sum + feature.details.length, 0),
			items: roundScope.length,
			records: records.size,
			verified: roundScope.filter(
				(item) => item.checkedAt !== undefined && !item.reopened,
			).length,
		},
	};
}

/** `none: …` / `none：…` — a hint that says the change has no visible effect. */
const NONE_HINT_RE = /^none\s*[:：]/i;

function isNoneHint(hint: string): boolean {
	return NONE_HINT_RE.test(hint.trim());
}

function evidenceEpochOf(item: UatItemView, byId: Map<string, RecordEntry>): number {
	let max = Date.parse(item.createdAt) || 0;
	for (const report of item.reports) {
		const record = byId.get(report);
		if (record && record.epochMs > max) max = record.epochMs;
	}
	return max;
}

function unique(values: readonly string[]): string[] {
	return [...new Set(values.filter((value) => value !== ""))];
}
