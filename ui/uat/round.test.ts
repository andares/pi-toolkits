import { describe, expect, it } from "vitest";
import {
	featureMeta,
	formatRelative,
	isoDay,
	pickRoundItems,
	roundSpan,
	splitColumns,
} from "./round";

describe("splitColumns", () => {
	it("keeps a short list in the left column", () => {
		expect(splitColumns([])).toEqual([[], []]);
		expect(splitColumns(["a"])).toEqual([["a"], []]);
		expect(splitColumns(["a", "b"])).toEqual([["a"], ["b"]]);
	});

	it("splits twelve rows into six and six", () => {
		const rows = Array.from({ length: 12 }, (_, index) => index + 1);
		const [left, right] = splitColumns(rows);
		expect(left).toEqual([1, 2, 3, 4, 5, 6]);
		expect(right).toEqual([7, 8, 9, 10, 11, 12]);
	});

	it("gives the extra row to the left column on odd counts", () => {
		const rows = Array.from({ length: 13 }, (_, index) => index + 1);
		const [left, right] = splitColumns(rows);
		expect(left).toHaveLength(7);
		expect(right).toHaveLength(6);
		expect(left[6]).toBe(7);
	});
});

describe("pickRoundItems", () => {
	const items = [{ batch: "B1" }, { batch: "B1" }, { batch: "B0" }, {}];

	it("keeps the named batch together", () => {
		expect(pickRoundItems(items, "B1")).toHaveLength(2);
	});

	it("falls back to every item when the batch is unknown or absent", () => {
		expect(pickRoundItems(items, "B-gone")).toHaveLength(4);
		expect(pickRoundItems(items, undefined)).toHaveLength(4);
	});
});

describe("roundSpan", () => {
	it("prints one day once and a range otherwise", () => {
		expect(roundSpan([{ at: "2026-12-02T09:00:00+08:00" }])).toBe("2026-12-02");
		expect(
			roundSpan([
				{ at: "2026-12-08T09:00:00+08:00" },
				{ at: "2026-12-02T09:00:00+08:00" },
			]),
		).toBe("2026-12-02 → 2026-12-08");
	});

	it("ignores records without a parseable time", () => {
		expect(roundSpan([{ at: undefined }, { at: "not a date" }])).toBeUndefined();
		expect(isoDay("not a date")).toBeUndefined();
	});
});

describe("formatRelative", () => {
	const now = Date.parse("2026-12-08T13:54:00+08:00");

	it("formats the elapsed time in both languages", () => {
		expect(formatRelative("2026-12-08T13:53:40+08:00", "en", now)).toBe("just now");
		expect(formatRelative("2026-12-08T13:52:00+08:00", "en", now)).toBe("2 min ago");
		expect(formatRelative("2026-12-08T13:52:00+08:00", "cn", now)).toBe("2 分钟前");
		expect(formatRelative("2026-12-08T09:00:00+08:00", "en", now)).toBe("4 h ago");
		expect(formatRelative("2026-12-06T09:00:00+08:00", "cn", now)).toBe("2 天前");
	});

	it("reads a missing or future stamp as just now", () => {
		expect(formatRelative(undefined, "en", now)).toBe("just now");
		expect(formatRelative("2026-12-09T09:00:00+08:00", "en", now)).toBe("just now");
	});
});

describe("featureMeta", () => {
	it("joins the area and the record count, and omits what is missing", () => {
		expect(
			featureMeta({ text: "", area: "permission", details: [], items: [], records: 4 }, "en"),
		).toBe("PERMISSION · 4 records");
		expect(
			featureMeta({ text: "", area: "permission", details: [], items: [], records: 4 }, "cn"),
		).toBe("PERMISSION · 4 条记录");
		expect(featureMeta({ text: "", details: [], items: [], records: 1 }, "en")).toBe("1 record");
		expect(
			featureMeta({ text: "", area: "keep", details: [], items: [], records: 0 }, "en"),
		).toBe("KEEP");
		expect(featureMeta({ text: "", details: [], items: [], records: 0 }, "en")).toBeUndefined();
	});
});
