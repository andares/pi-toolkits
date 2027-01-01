import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	appendEvent,
	deriveState,
	ledgerPath,
	newEventId,
	parseEvents,
	planClean,
	cleanPlanIsEmpty,
	readEvents,
	roundItems,
	type CandidateEvent,
	type CheckEvent,
	type ItemEvent,
	type UatEvent,
} from "./ledger.js";
import { createRecord, type RecordEntry } from "./records.js";
import { MAX_FEATURE_CHARS, MAX_FEATURE_DETAILS, MAX_FEATURES_PER_ROUND } from "./constants.js";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "uat-ledger-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

let counter = 0;

/**
 * Local ISO timestamp with seconds and the machine's own offset.
 *
 * Tests must not hardcode `+08:00`: records are written in local time, and a
 * fixed offset silently shifts every comparison by the machine's timezone.
 */
function isoSeconds(date: Date): string {
	const pad = (value: number): string => String(value).padStart(2, "0");
	const offset = -date.getTimezoneOffset();
	const sign = offset >= 0 ? "+" : "-";
	const absolute = Math.abs(offset);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
		date.getHours(),
	)}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(
		Math.floor(absolute / 60),
	)}:${pad(absolute % 60)}`;
}

function event<T extends Omit<UatEvent, "v" | "id" | "ts">>(
	body: T,
	ts = isoSeconds(new Date(2026, 10, 13, 21, 0)),
): UatEvent {
	counter += 1;
	return { v: 1, id: `e-test-${counter}`, ts, ...body } as unknown as UatEvent;
}

function record(title: string, at: Date): RecordEntry {
	return createRecord(root, { title, body: "body", now: at }).entry;
}

function candidate(report: string, behavior = "operator sees it"): CandidateEvent {
	return event({ type: "candidate", report, title: report, behavior }) as CandidateEvent;
}

function item(
	id: string,
	reports: string[],
	ts = isoSeconds(new Date(2026, 10, 13, 21, 0)),
): ItemEvent {
	return event(
		{ type: "item", item: id, title: id, summary: "summary", reports },
		ts,
	) as ItemEvent;
}

function check(id: string, ts: string): CheckEvent {
	return event({ type: "check", item: id }, ts) as CheckEvent;
}

function reject(id: string, note: string, ts?: string): UatEvent {
	return event({ type: "reject", item: id, note }, ts);
}

function unreject(id: string, ts?: string): UatEvent {
	return event({ type: "unreject", item: id }, ts);
}

function send(items: string[], ts?: string): UatEvent {
	return event({ type: "send", items }, ts);
}

describe("event stream", () => {
	it("appends and reads back", () => {
		const file = ledgerPath(root);
		appendEvent(file, candidate("a"));
		appendEvent(file, item("U-1", ["a"]));
		const { events, skipped } = readEvents(file);
		expect(events).toHaveLength(2);
		expect(skipped).toBe(0);
		expect(events[0]?.type).toBe("candidate");
	});

	it("skips malformed lines and duplicate ids", () => {
		const duplicate = candidate("a");
		const parsed = parseEvents(
			[
				JSON.stringify(duplicate),
				"{not json",
				JSON.stringify(duplicate),
				JSON.stringify({ id: "x", ts: "t", v: 1, type: "nope" }),
			].join("\n"),
		);
		expect(parsed.events).toHaveLength(1);
		expect(parsed.skipped).toBe(2);
	});

	it("skips structurally invalid events instead of crashing derivation", () => {
		const parsed = parseEvents(
			JSON.stringify({
				v: 1,
				id: "bad-item",
				ts: "2026-11-13T21:00+08:00",
				type: "item",
				item: "U-bad",
				title: "bad",
				summary: "missing reports",
			}),
		);
		expect(parsed.events).toEqual([]);
		expect(parsed.skipped).toBe(1);
		expect(() => deriveState([], parsed.events)).not.toThrow();
	});

	it("repairs a file whose last line has no newline", () => {
		const file = ledgerPath(root);
		mkdirSync(join(root, ".agents/uat"), { recursive: true });
		writeFileSync(file, JSON.stringify(candidate("a")), "utf8");
		appendEvent(file, candidate("b"));
		const text = readFileSync(file, "utf8");
		expect(text.endsWith("\n")).toBe(true);
		expect(readEvents(file).events).toHaveLength(2);
	});

	it("generates distinct ids", () => {
		const ids = new Set(Array.from({ length: 50 }, () => newEventId()));
		expect(ids.size).toBe(50);
	});

	it("parses the page's rejection and delivery events", () => {
		const ts = isoSeconds(new Date(2026, 10, 13, 21, 0));
		const raw = [
			JSON.stringify(reject("U-1", "the date loses its year", ts)),
			JSON.stringify(unreject("U-1", ts)),
			JSON.stringify(send(["U-1"], ts)),
		].join("\n");
		const parsed = parseEvents(raw);
		expect(parsed.skipped).toBe(0);
		expect(parsed.events.map((entry) => entry.type)).toEqual(["reject", "unreject", "send"]);
	});

	it("skips a reject without a note instead of crashing derivation", () => {
		const ts = isoSeconds(new Date(2026, 10, 13, 21, 0));
		const raw = JSON.stringify({ v: 1, id: "e-bad", ts, type: "reject", item: "U-1" });
		expect(parseEvents(raw).skipped).toBe(1);
	});
});

describe("derivation", () => {
	it("keeps unreferenced records pending and enriches them", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const state = deriveState([a, b], [candidate(a.id, "alpha behaviour")]);
		expect(state.pending.map((entry) => entry.id)).toEqual([b.id, a.id]);
		expect(state.pending[1]?.behavior).toBe("alpha behaviour");
		expect(state.counts.pending).toBe(2);
	});

	it("maps one record into several items and several records into one item", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const state = deriveState(
			[a, b],
			[item("U-1", [a.id]), item("U-2", [a.id, b.id]), event({ type: "link", item: "U-2", reports: [a.id] })],
		);
		expect(state.items).toHaveLength(2);
		expect(state.items.find((entry) => entry.id === "U-2")?.reports).toEqual([a.id, b.id]);
		expect(state.pending).toEqual([]);
	});

	it("reopens an item when new evidence is newer than the check", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 14, 9, 0));
		const state = deriveState(
			[a, b],
			[
				item("U-1", [a.id], isoSeconds(new Date(2026, 10, 13, 20, 0))),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 21, 0))),
				event(
					{ type: "link", item: "U-1", reports: [b.id] },
					isoSeconds(new Date(2026, 10, 14, 10, 0)),
				),
			],
		);
		const entry = state.items.find((candidateItem) => candidateItem.id === "U-1");
		expect(entry?.checkedAt).toBe(isoSeconds(new Date(2026, 10, 13, 21, 0)));
		expect(entry?.reopened).toBe(true);
		expect(state.open.map((candidateItem) => candidateItem.id)).toEqual(["U-1"]);
		expect(state.checked).toEqual([]);
	});

	it("reopens when evidence is linked later in the same minute as the check", () => {
		const a = record("alpha", new Date(2026, 10, 13, 21, 7));
		const b = record("beta", new Date(2026, 10, 13, 21, 7));
		const state = deriveState(
			[a, b],
			[
				item("U-1", [a.id], isoSeconds(new Date(2026, 10, 13, 21, 6, 0))),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 21, 7, 10))),
				event(
					{ type: "link", item: "U-1", reports: [b.id] },
					isoSeconds(new Date(2026, 10, 13, 21, 7, 50)),
				),
			],
		);
		expect(state.open.map((entry) => entry.id)).toEqual(["U-1"]);
		expect(state.items[0]?.reopened).toBe(true);
	});

	it("keeps a checked item checked when no newer evidence exists", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				item("U-1", [a.id], isoSeconds(new Date(2026, 10, 13, 20, 0))),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 21, 0))),
			],
		);
		expect(state.checked.map((entry) => entry.id)).toEqual(["U-1"]);
		expect(state.open).toEqual([]);
	});

	it("unchecks on the uncheck event", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				item("U-1", [a.id], "2026-11-13T20:00+08:00"),
				check("U-1", "2026-11-13T21:00+08:00"),
				event({ type: "uncheck", item: "U-1" }, "2026-11-13T22:00+08:00"),
			],
		);
		expect(state.open.map((entry) => entry.id)).toEqual(["U-1"]);
	});

	it("merges sources into the target and hides them", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const state = deriveState(
			[a, b],
			[
				item("U-1", [a.id]),
				item("U-2", [b.id]),
				event({ type: "merge", item: "U-1", sources: ["U-2"] }),
			],
		);
		expect(state.items.map((entry) => entry.id)).toEqual(["U-1"]);
		expect(state.items[0]?.reports).toEqual([a.id, b.id]);
		expect(state.pending).toEqual([]);
	});

	it("drops an item without resurrecting its evidence as pending", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState([a], [item("U-1", [a.id]), event({ type: "drop", item: "U-1", reason: "abandoned" })]);
		expect(state.items).toEqual([]);
		// Dropping retires the behaviour and its evidence; putting the records
		// back into pending would recreate the abandoned work on the next run.
		expect(state.pending).toEqual([]);
	});

	it("reopens a checked target when an unchecked item is merged into it", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 12, 9, 0));
		const state = deriveState(
			[a, b],
			[
				item("U-target", [a.id], isoSeconds(new Date(2026, 10, 13, 10, 0))),
				item("U-source", [b.id], isoSeconds(new Date(2026, 10, 12, 10, 0))),
				check("U-target", isoSeconds(new Date(2026, 10, 13, 11, 0))),
				event(
					{ type: "merge", item: "U-target", sources: ["U-source"] },
					isoSeconds(new Date(2026, 10, 13, 12, 0)),
				),
			],
		);
		expect(state.open.map((entry) => entry.id)).toEqual(["U-target"]);
		expect(state.checked).toEqual([]);
	});

	it("amends the text without touching evidence", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[item("U-1", [a.id]), event({ type: "amend", item: "U-1", title: "renamed", steps: ["click"] })],
		);
		expect(state.items[0]?.title).toBe("renamed");
		expect(state.items[0]?.steps).toEqual(["click"]);
		expect(state.items[0]?.reports).toEqual([a.id]);
	});

	it("reports evidence ids that no longer exist on disk", () => {
		const state = deriveState([], [item("U-1", ["gone"])]);
		expect(state.items[0]?.missingReports).toEqual(["gone"]);
	});

	it("keeps a none: hint record out of the queue and counts it as retired", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const state = deriveState(
			[a, b],
			[
				candidate(a.id, "alpha behaviour"),
				event({
					type: "candidate",
					report: b.id,
					title: b.id,
					behavior: "docs only",
					hint: "  None：internal docs, nothing to test  ",
				}),
			],
		);
		expect(state.pending.map((entry) => entry.id)).toEqual([a.id]);
		expect(state.counts.retired).toBe(1);
		expect(state.retired[0]).toMatchObject({ id: b.id, reason: "none" });
	});

	it("does not treat a hint that merely mentions none as a retirement", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				event({
					type: "candidate",
					report: a.id,
					title: a.id,
					behavior: "operator sees it",
					hint: "open the list, nothing none-ish about it",
				}),
			],
		);
		expect(state.pending.map((entry) => entry.id)).toEqual([a.id]);
		expect(state.counts.retired).toBe(0);
	});

	it("splits pending into new records and legacy files", () => {
		const fresh = record("fresh", new Date(2026, 10, 13, 9, 0));
		const legacy = record("legacy", new Date(2026, 10, 12, 9, 0));
		const state = deriveState([fresh, legacy], [candidate(fresh.id, "fresh behaviour")]);
		const byId = new Map(state.pending.map((entry) => [entry.id, entry]));
		expect(byId.get(fresh.id)?.hasBehavior).toBe(true);
		expect(byId.get(legacy.id)?.hasBehavior).toBe(false);
		expect(state.counts.pendingNew).toBe(1);
		expect(state.counts.pendingLegacy).toBe(1);
		expect(state.counts.pending).toBe(2);
	});

	it("retires records by drop even when no item exists", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				event(
					{ type: "drop", reports: [a.id], reason: "absorbed by a later item" },
					"2026-11-13T22:00+08:00",
				),
			],
		);
		expect(state.items).toEqual([]);
		expect(state.pending).toEqual([]);
		expect(state.counts.retired).toBe(1);
		expect(state.retired[0]).toMatchObject({ id: a.id, reason: "dropped" });
	});

	it("keeps an accepted item accepted when an older record is attached", () => {
		const recent = record("recent", new Date(2026, 10, 10, 9, 0));
		const old = record("old", new Date(2026, 10, 5, 9, 0));
		const state = deriveState(
			[recent, old],
			[
				item("U-1", [recent.id], isoSeconds(new Date(2026, 10, 10, 20, 0))),
				check("U-1", isoSeconds(new Date(2026, 10, 12, 21, 0))),
				event(
					{ type: "link", item: "U-1", reports: [old.id] },
					isoSeconds(new Date(2026, 10, 13, 9, 0)),
				),
			],
		);
		expect(state.checked.map((entry) => entry.id)).toEqual(["U-1"]);
		expect(state.items[0]?.reopened).toBe(false);
	});

	it("does not reopen when the attached record predates the check's minute", () => {
		const recent = record("recent", new Date(2026, 10, 13, 21, 5));
		const earlier = record("earlier", new Date(2026, 10, 13, 21, 6));
		const state = deriveState(
			[recent, earlier],
			[
				item("U-1", [recent.id], isoSeconds(new Date(2026, 10, 13, 21, 5, 30))),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 21, 7, 40))),
				event(
					{ type: "link", item: "U-1", reports: [earlier.id] },
					isoSeconds(new Date(2026, 10, 13, 23, 0)),
				),
			],
		);
		expect(state.checked.map((entry) => entry.id)).toEqual(["U-1"]);
	});

	it("reopens when a record newer than the check lands later", () => {
		const recent = record("recent", new Date(2026, 10, 13, 21, 5));
		const newer = record("newer", new Date(2026, 10, 14, 8, 0));
		const state = deriveState(
			[recent, newer],
			[
				item("U-1", [recent.id], isoSeconds(new Date(2026, 10, 13, 21, 5, 30))),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 21, 7, 40))),
				event(
					{ type: "link", item: "U-1", reports: [newer.id] },
					isoSeconds(new Date(2026, 10, 14, 10, 0)),
				),
			],
		);
		expect(state.open.map((entry) => entry.id)).toEqual(["U-1"]);
		expect(state.items[0]?.reopened).toBe(true);
	});
});

describe("rejections and delivery", () => {
	it("moves a rejected item out of open and keeps the note", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const at = isoSeconds(new Date(2026, 10, 13, 21, 0));
		const state = deriveState(
			[a],
			[item("U-1", [a.id], at), reject("U-1", "the date loses its year", at)],
		);
		const entry = state.items[0];
		expect(state.open).toEqual([]);
		expect(state.sentBack.map((candidateItem) => candidateItem.id)).toEqual(["U-1"]);
		expect(state.review.map((candidateItem) => candidateItem.id)).toEqual(["U-1"]);
		expect(state.counts).toMatchObject({ items: 1, open: 0, sentBack: 1, checked: 0 });
		expect(entry?.rejectedAt).toBe(at);
		expect(entry?.rejectNote).toBe("the date loses its year");
		expect(entry?.checkedAt).toBeUndefined();
	});

	it("clears a rejection when the operator accepts the item", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				item("U-1", [a.id]),
				reject("U-1", "fix it", isoSeconds(new Date(2026, 10, 13, 21, 0))),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 22, 0))),
			],
		);
		const entry = state.items[0];
		expect(state.sentBack).toEqual([]);
		expect(state.checked.map((candidateItem) => candidateItem.id)).toEqual(["U-1"]);
		expect(entry?.rejectedAt).toBeUndefined();
		expect(entry?.rejectNote).toBeUndefined();
		expect(entry?.deliveredAt).toBeUndefined();
	});

	it("returns a rejected item to open on unreject", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				item("U-1", [a.id]),
				reject("U-1", "fix it", isoSeconds(new Date(2026, 10, 13, 21, 0))),
				unreject("U-1", isoSeconds(new Date(2026, 10, 13, 22, 0))),
			],
		);
		expect(state.open.map((candidateItem) => candidateItem.id)).toEqual(["U-1"]);
		expect(state.sentBack).toEqual([]);
		expect(state.items[0]?.rejectedAt).toBeUndefined();
		expect(state.items[0]?.rejectNote).toBeUndefined();
	});

	it("replaces the note when the operator edits a rejection", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const first = isoSeconds(new Date(2026, 10, 13, 21, 0));
		const second = isoSeconds(new Date(2026, 10, 13, 21, 5));
		const state = deriveState(
			[a],
			[item("U-1", [a.id]), reject("U-1", "first note", first), reject("U-1", "second note", second)],
		);
		expect(state.sentBack).toHaveLength(1);
		expect(state.items[0]?.rejectNote).toBe("second note");
		expect(state.items[0]?.rejectedAt).toBe(second);
	});

	it("marks a delivered rejection and clears delivery when the note changes", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const at = isoSeconds(new Date(2026, 10, 13, 21, 0));
		const delivered = isoSeconds(new Date(2026, 10, 13, 21, 5));
		let state = deriveState(
			[a],
			[item("U-1", [a.id]), reject("U-1", "fix it", at), send(["U-1"], delivered)],
		);
		expect(state.items[0]?.deliveredAt).toBe(delivered);

		state = deriveState(
			[a],
			[
				item("U-1", [a.id]),
				reject("U-1", "fix it", at),
				send(["U-1"], delivered),
				reject("U-1", "a different fix", isoSeconds(new Date(2026, 10, 13, 21, 10))),
			],
		);
		expect(state.items[0]?.deliveredAt).toBeUndefined();
		expect(state.sentBack).toHaveLength(1);
	});

	it("ignores delivery for accepted and unknown items", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				item("U-1", [a.id]),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 21, 0))),
				send(["U-1", "U-ghost"], isoSeconds(new Date(2026, 10, 13, 22, 0))),
			],
		);
		expect(state.items[0]?.deliveredAt).toBeUndefined();
		expect(state.sentBack).toEqual([]);
	});

	it("transfers a rejection into an unaccepted target on merge", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const rejectedAt = isoSeconds(new Date(2026, 10, 13, 21, 0));
		const state = deriveState(
			[a, b],
			[
				item("U-1", [a.id]),
				item("U-2", [b.id]),
				reject("U-2", "fix beta", rejectedAt),
				event({ type: "merge", item: "U-1", sources: ["U-2"] }),
			],
		);
		const target = state.items.find((candidateItem) => candidateItem.id === "U-1");
		expect(target?.rejectedAt).toBe(rejectedAt);
		expect(target?.rejectNote).toBe("fix beta");
		expect(state.sentBack.map((candidateItem) => candidateItem.id)).toEqual(["U-1"]);
		expect(state.items.some((candidateItem) => candidateItem.id === "U-2")).toBe(false);
	});

	it("keeps the newer rejection when merging two rejected items", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const first = isoSeconds(new Date(2026, 10, 13, 21, 0));
		const second = isoSeconds(new Date(2026, 10, 13, 21, 5));
		const state = deriveState(
			[a, b],
			[
				item("U-1", [a.id]),
				item("U-2", [b.id]),
				reject("U-1", "target note", first),
				reject("U-2", "source note", second),
				event({ type: "merge", item: "U-1", sources: ["U-2"] }),
			],
		);
		expect(state.items[0]?.rejectNote).toBe("source note");
		expect(state.items[0]?.rejectedAt).toBe(second);
	});

	it("does not let an accepted source clear the target's rejection", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const state = deriveState(
			[a, b],
			[
				item("U-1", [a.id]),
				item("U-2", [b.id]),
				reject("U-1", "target note", isoSeconds(new Date(2026, 10, 13, 21, 0))),
				check("U-2", isoSeconds(new Date(2026, 10, 13, 21, 5))),
				event({ type: "merge", item: "U-1", sources: ["U-2"] }),
			],
		);
		const target = state.items.find((candidateItem) => candidateItem.id === "U-1");
		expect(target?.rejectedAt).toBeDefined();
		expect(target?.checkedAt).toBeUndefined();
		expect(state.sentBack.map((candidateItem) => candidateItem.id)).toEqual(["U-1"]);
	});

	it("keeps review in evidence order with rejected items in place", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const c = record("gamma", new Date(2026, 10, 13, 11, 0));
		const state = deriveState(
			[a, b, c],
			[
				item("U-1", [a.id], isoSeconds(new Date(2026, 10, 13, 9, 0))),
				item("U-2", [b.id], isoSeconds(new Date(2026, 10, 13, 10, 0))),
				item("U-3", [c.id], isoSeconds(new Date(2026, 10, 13, 11, 0))),
				reject("U-2", "fix beta", isoSeconds(new Date(2026, 10, 13, 21, 0))),
			],
		);
		expect(state.review.map((candidateItem) => candidateItem.id)).toEqual(["U-3", "U-2", "U-1"]);
		expect(state.open.map((candidateItem) => candidateItem.id)).toEqual(["U-3", "U-1"]);
		expect(state.sentBack.map((candidateItem) => candidateItem.id)).toEqual(["U-2"]);
		expect(state.counts).toMatchObject({ open: 2, sentBack: 1, checked: 0, items: 3 });
	});
});

describe("page language and round summary", () => {
	function itemIn(
		id: string,
		reports: string[],
		batch?: string,
		area?: string,
		ts = isoSeconds(new Date(2026, 10, 13, 21, 0)),
	): ItemEvent {
		return event(
			{ type: "item", item: id, title: id, summary: "summary", reports, batch, area },
			ts,
		) as ItemEvent;
	}

	function features(
		batch: string | undefined,
		list: Array<{ text: string; area?: string; details?: string[]; items?: string[] }>,
		ts = isoSeconds(new Date(2026, 10, 13, 21, 0)),
	): UatEvent {
		return event({ type: "features", batch, features: list }, ts);
	}

	it("defaults to English and lets the latest lang event win", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		expect(deriveState([a], [item("U-1", [a.id])]).lang).toBe("en");
		const state = deriveState(
			[a],
			[
				item("U-1", [a.id]),
				event({ type: "lang", lang: "cn" }),
				event({ type: "lang", lang: "en" }),
				event({ type: "lang", lang: "cn" }),
			],
		);
		expect(state.lang).toBe("cn");
	});

	it("skips a lang event with an unknown value", () => {
		const parsed = parseEvents(
			JSON.stringify({ v: 1, id: "e-lang", ts: "2026-11-13T21:00:00+08:00", type: "lang", lang: "fr" }),
		);
		expect(parsed.events).toEqual([]);
		expect(parsed.skipped).toBe(1);
	});

	it("keeps only the latest features list", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				item("U-1", [a.id]),
				features("B1", [{ text: "first" }]),
				features("B1", [{ text: "second" }]),
			],
		);
		expect(state.round.features.map((feature) => feature.text)).toEqual(["second"]);
	});

	it("drops citations to items that are no longer on the page", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				item("U-1", [a.id]),
				features("B1", [{ text: "one", items: ["U-1", "U-ghost"] }]),
			],
		);
		expect(state.round.features[0]?.items).toEqual(["U-1"]);
		expect(state.round.features[0]?.records).toBe(1);
	});

	it("keeps a row's highlights and counts them", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				itemIn("U-1", [a.id], "B1"),
				features("B1", [
					{
						text: "The payment module now handles refunds end to end.",
						details: ["Refunds from the order page.", "The month close no longer blocks."],
						items: ["U-1"],
					},
				]),
			],
		);
		expect(state.round.features[0]?.details).toEqual([
			"Refunds from the order page.",
			"The month close no longer blocks.",
		]);
		expect(state.round.counts).toMatchObject({ features: 1, details: 2 });
	});

	it("renders legacy rows without details as flat rows", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[itemIn("U-1", [a.id], "B1"), features("B1", [{ text: "one", items: ["U-1"] }])],
		);
		expect(state.round.features[0]?.details).toEqual([]);
		expect(state.round.counts.details).toBe(0);
	});

	it("takes the area from the first cited item when the row omits it", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[a],
			[
				itemIn("U-1", [a.id], "B1", "permission"),
				features("B1", [{ text: "one", items: ["U-1"] }]),
			],
		);
		expect(state.round.features[0]?.area).toBe("permission");
	});

	it("counts records behind the cited items, not the whole batch", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const c = record("gamma", new Date(2026, 10, 13, 11, 0));
		const state = deriveState(
			[a, b, c],
			[
				itemIn("U-1", [a.id, b.id], "B1"),
				itemIn("U-2", [c.id], "B1"),
				features("B1", [{ text: "one", items: ["U-1"] }]),
			],
		);
		expect(state.round.features[0]?.records).toBe(2);
		expect(state.round.counts).toMatchObject({ features: 1, items: 2, records: 3 });
	});

	it("scopes header counts to the batch, falling back to every live item", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const c = record("gamma", new Date(2026, 10, 13, 11, 0));
		const scoped = deriveState(
			[a, b, c],
			[
				itemIn("U-1", [a.id], "B1"),
				itemIn("U-2", [b.id], "B1"),
				itemIn("U-3", [c.id], "B0"),
				features("B1", [{ text: "one", items: ["U-1"] }]),
			],
		);
		expect(scoped.round.counts.items).toBe(2);

		const missingBatch = deriveState(
			[a, b, c],
			[
				itemIn("U-1", [a.id], "B1"),
				itemIn("U-2", [b.id], "B1"),
				itemIn("U-3", [c.id], "B0"),
				features("B-gone", [{ text: "one" }]),
			],
		);
		expect(missingBatch.round.counts.items).toBe(3);
	});

	it("counts verified only when accepted and not reopened", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const state = deriveState(
			[a, b],
			[
				itemIn("U-1", [a.id], "B1"),
				itemIn("U-2", [b.id], "B1"),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 22, 0))),
				features("B1", [{ text: "one" }]),
			],
		);
		expect(state.round.counts).toMatchObject({ items: 2, verified: 1 });
	});

	it("roundItems prefers the batch and falls back when it is empty", () => {
		const a = record("alpha", new Date(2026, 10, 13, 9, 0));
		const b = record("beta", new Date(2026, 10, 13, 10, 0));
		const state = deriveState(
			[a, b],
			[itemIn("U-1", [a.id], "B1"), itemIn("U-2", [b.id], "B0")],
		);
		expect(roundItems(state.items, "B1").map((entry) => entry.id)).toEqual(["U-1"]);
		expect(roundItems(state.items, "B-gone").map((entry) => entry.id).sort()).toEqual([
			"U-1",
			"U-2",
		]);
	});

	it("skips a features event beyond the row cap", () => {
		const list = Array.from({ length: MAX_FEATURES_PER_ROUND + 1 }, (_, index) => ({
			text: `feature ${index}`,
		}));
		const parsed = parseEvents(
			JSON.stringify({
				v: 1,
				id: "e-many",
				ts: "2026-11-13T21:00:00+08:00",
				type: "features",
				features: list,
			}),
		);
		expect(parsed.events).toEqual([]);
		expect(parsed.skipped).toBe(1);
	});

	it("keeps legacy long Chinese headlines while enforcing the payload cap", () => {
		const valid = JSON.stringify({
			v: 1,
			id: "e-valid",
			ts: "2026-11-13T21:00:00+08:00",
			type: "features",
			features: [{ text: "x".repeat(MAX_FEATURE_CHARS) }],
		});
		// The 12-Han rule is a write-time headline rule, not a read-time ledger
		// migration: a pre-existing sentence stays visible until regeneration.
		const legacy = JSON.stringify({
			v: 1,
			id: "e-legacy-headline",
			ts: "2026-11-13T21:00:30+08:00",
			type: "features",
			features: [{ text: "权限模块新增审批修复若干问题" }],
		});
		const invalid = JSON.stringify({
			v: 1,
			id: "e-too-long",
			ts: "2026-11-13T21:01:00+08:00",
			type: "features",
			features: [{ text: "x".repeat(MAX_FEATURE_CHARS + 1) }],
		});
		const parsed = parseEvents(`${valid}\n${legacy}\n${invalid}`);
		expect(parsed.events).toHaveLength(2);
		expect(parsed.skipped).toBe(1);
		expect(deriveState([], parsed.events).round.features[0]?.text).toBe(
			"权限模块新增审批修复若干问题",
		);
	});

	it("skips a features event with an empty or over-count details list", () => {
		const base = {
			v: 1,
			ts: "2026-11-13T21:00:00+08:00",
			type: "features",
		};
		const ok = JSON.stringify({
			...base,
			id: "e-details",
			features: [{ text: "one", details: ["a", "b"] }],
		});
		const blank = JSON.stringify({
			...base,
			id: "e-blank-detail",
			features: [{ text: "one", details: ["  "] }],
		});
		const many = JSON.stringify({
			...base,
			id: "e-many-details",
			features: [
				{
					text: "one",
					details: Array.from({ length: MAX_FEATURE_DETAILS + 1 }, (_, index) => `d${index}`),
				},
			],
		});
		const parsed = parseEvents(`${ok}\n${blank}\n${many}`);
		expect(parsed.events).toHaveLength(1);
		expect(parsed.skipped).toBe(2);
	});
});

describe("planClean", () => {
	function cleanState() {
		const accepted = record("accepted", new Date(2026, 10, 13, 9, 0));
		const open = record("open", new Date(2026, 10, 13, 10, 0));
		const sentBack = record("sent-back", new Date(2026, 10, 13, 11, 0));
		const reopened = record("reopened", new Date(2026, 10, 13, 12, 0));
		const newer = record("newer evidence", new Date(2026, 10, 13, 14, 0));
		const pending = record("pending", new Date(2026, 10, 13, 15, 0));
		const records = [accepted, open, sentBack, reopened, newer, pending];
		const events: UatEvent[] = [
			item("U-accepted", [accepted.id], isoSeconds(new Date(2026, 10, 13, 9, 30))),
			check("U-accepted", isoSeconds(new Date(2026, 10, 13, 10, 0))),
			item("U-open", [open.id]),
			item("U-sent-back", [sentBack.id]),
			reject("U-sent-back", "needs another look"),
			item("U-reopened", [reopened.id], isoSeconds(new Date(2026, 10, 13, 12, 30))),
			check("U-reopened", isoSeconds(new Date(2026, 10, 13, 12, 45))),
			event(
				{ type: "link", item: "U-reopened", reports: [newer.id] },
				isoSeconds(new Date(2026, 10, 13, 14, 30)),
			),
			event(
				{ type: "features", features: [{ text: "one thing", items: ["U-accepted"] }] },
				isoSeconds(new Date(2026, 10, 13, 16, 0)),
			),
		];
		return { records, events, pending };
	}

	it("plans the unaccepted items, the unclustered records and the shipped list", () => {
		const { records, events, pending } = cleanState();
		const plan = planClean(deriveState(records, events));
		expect(plan.items.sort()).toEqual(["U-open", "U-reopened", "U-sent-back"]);
		expect(plan.reports).toEqual([pending.id]);
		expect(plan.features).toBe(true);
		expect(cleanPlanIsEmpty(plan)).toBe(false);
	});

	it("derives an empty review queue after the plan is written as events", () => {
		const { records, events } = cleanState();
		const plan = planClean(deriveState(records, events));
		const at = isoSeconds(new Date(2026, 10, 13, 17, 0));
		const written: UatEvent[] = [
			...events,
			...plan.items.map((id) => event({ type: "drop", item: id, reason: "clean" }, at)),
			...(plan.reports.length > 0
				? [event({ type: "drop", reports: plan.reports, reason: "clean" }, at)]
				: []),
			...(plan.features ? [event({ type: "features", features: [] }, at)] : []),
		];
		const state = deriveState(records, written);
		expect(state.review).toEqual([]);
		expect(state.pending).toEqual([]);
		expect(state.checked.map((entry) => entry.id)).toEqual(["U-accepted"]);
		expect(state.round.features).toEqual([]);
		expect(state.retired.some((entry) => entry.reason === "dropped")).toBe(true);
	});

	it("is empty when everything is accepted and the shipped list is blank", () => {
		const accepted = record("accepted", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[accepted],
			[
				item("U-accepted", [accepted.id], isoSeconds(new Date(2026, 10, 13, 9, 30))),
				check("U-accepted", isoSeconds(new Date(2026, 10, 13, 10, 0))),
			],
		);
		const plan = planClean(state);
		expect(plan).toEqual({ items: [], reports: [], features: false, changelog: false });
		expect(cleanPlanIsEmpty(plan)).toBe(true);
	});
});

describe("changelog events", () => {
	type Entry = { zh: string; en: string; reports: string[] };
	const entry = (overrides: Partial<Entry> = {}): Entry => ({
		zh: "新增 Changelog 页签",
		en: "Adds a Changelog tab",
		reports: ["r-1"],
		...overrides,
	});

	it("parses valid changelog and changelog-write events", () => {
		const parsed = parseEvents(
			[
				JSON.stringify(event({ type: "changelog", entries: [entry()] })),
				JSON.stringify(
					event({
						type: "changelog-write",
						target: "unreleased",
						file: "CHANGELOG.md",
						entries: [entry()],
					}),
				),
				JSON.stringify(
					event({
						type: "changelog-write",
						target: "version",
						version: "1.10.0",
						file: "CHANGELOG.md",
						entries: [entry()],
					}),
				),
			].join("\n"),
		);
		expect(parsed.skipped).toBe(0);
		expect(parsed.events).toHaveLength(3);
	});

	it("skips empty lines, multi-line text, over-long lines and empty reports", () => {
		const bad = [
			{ ...entry(), zh: "  " },
			{ ...entry(), en: "" },
			{ ...entry(), zh: "a\nb" },
			{ ...entry(), en: "a\r\nb" },
			{ ...entry(), zh: "x".repeat(401) },
			{ ...entry(), reports: [] },
			{ ...entry(), reports: ["  "] },
		];
		const lines = bad.map((row, index) =>
			JSON.stringify({
				v: 1,
				id: `e-bad-${index}`,
				ts: "2026-12-31T12:00:00+08:00",
				type: "changelog",
				entries: [row],
			}),
		);
		const parsed = parseEvents(lines.join("\n"));
		expect(parsed.events).toHaveLength(0);
		expect(parsed.skipped).toBe(lines.length);
	});

	it("skips a version-target write without a version, and accepts an empty draft", () => {
		const parsed = parseEvents(
			[
				JSON.stringify({
					v: 1,
					id: "e-bad-write",
					ts: "t",
					type: "changelog-write",
					target: "version",
					file: "CHANGELOG.md",
					entries: [entry()],
				}),
				JSON.stringify({
					v: 1,
					id: "e-empty-draft",
					ts: "t",
					type: "changelog",
					entries: [],
				}),
			].join("\n"),
		);
		expect(parsed.skipped).toBe(1);
		expect(parsed.events).toHaveLength(1);
		expect(parsed.events[0]?.type).toBe("changelog");
	});

	it("derives the latest draft, hides written entries and records generatedAt/hasDraft", () => {
		const r1 = record("one", new Date(2026, 10, 13, 9, 0));
		const r2 = record("two", new Date(2026, 10, 13, 10, 0));
		const events: UatEvent[] = [
			item("U-1", [r1.id, r2.id]),
			event(
				{ type: "changelog", entries: [entry({ zh: "旧草稿", reports: [r1.id] })] },
				"2026-11-13T20:00:00+08:00",
			),
			event(
				{
					type: "changelog",
					entries: [
						entry({ zh: "第一条", reports: [r1.id] }),
						entry({ zh: "第二条", reports: [r2.id] }),
					],
				},
				"2026-11-13T21:00:00+08:00",
			),
			event(
				{
					type: "changelog-write",
					target: "unreleased",
					file: "CHANGELOG.dev.md",
					entries: [entry({ zh: "第一条", reports: [r1.id] })],
				},
				"2026-11-13T22:00:00+08:00",
			),
		];
		const state = deriveState([r1, r2], events);
		expect(state.changelog.hasDraft).toBe(true);
		expect(state.changelog.generatedAt).toBe("2026-11-13T21:00:00+08:00");
		expect(state.changelog.draft.map((row) => row.zh)).toEqual(["第二条"]);
		expect(state.changelog.written).toEqual([r1.id]);
		expect(state.changelog.candidates).toEqual([r2.id]);
	});

	it("keeps an entry visible while any of its reports is still unwritten", () => {
		const r1 = record("one", new Date(2026, 10, 13, 9, 0));
		const r2 = record("two", new Date(2026, 10, 13, 10, 0));
		const state = deriveState(
			[r1, r2],
			[
				item("U-1", [r1.id, r2.id]),
				event({
					type: "changelog",
					entries: [entry({ zh: "合并的一条", reports: [r1.id, r2.id] })],
				}),
				event({
					type: "changelog-write",
					target: "unreleased",
					file: "CHANGELOG.md",
					entries: [entry({ zh: "合并的一条", reports: [r1.id] })],
				}),
			],
		);
		expect(state.changelog.draft).toHaveLength(1);
		expect(state.changelog.candidates).toEqual([r2.id]);
	});

	it("hasDraft is true for an empty draft and candidates exclude sent-back items", () => {
		const r1 = record("one", new Date(2026, 10, 13, 9, 0));
		const r2 = record("two", new Date(2026, 10, 13, 10, 0));
		const state = deriveState(
			[r1, r2],
			[
				item("U-open", [r1.id]),
				item("U-back", [r2.id]),
				reject("U-back", "not done"),
				event({ type: "changelog", entries: [] }),
			],
		);
		expect(state.changelog.hasDraft).toBe(true);
		expect(state.changelog.draft).toEqual([]);
		expect(state.changelog.candidates).toEqual([r1.id]);
	});

	it("candidates ignore dropped/merged items and missing records", () => {
		const r1 = record("one", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[r1],
			[
				item("U-1", [r1.id, "ghost-record"]),
				event({ type: "drop", item: "U-1", reason: "clean" }),
			],
		);
		expect(state.changelog.candidates).toEqual([]);
	});

	it("planClean clears a changelog draft", () => {
		const r1 = record("one", new Date(2026, 10, 13, 9, 0));
		const state = deriveState(
			[r1],
			[
				item("U-1", [r1.id]),
				check("U-1", isoSeconds(new Date(2026, 10, 13, 10, 0))),
				event({ type: "changelog", entries: [entry({ reports: [r1.id] })] }),
			],
		);
		const plan = planClean(state);
		expect(plan.changelog).toBe(true);
		expect(cleanPlanIsEmpty(plan)).toBe(false);
	});
});
