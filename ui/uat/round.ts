/**
 * Round-summary helpers — pure, so the layout rules can be tested without a DOM.
 *
 * The view is deliberately dumb: split the list into two columns, format a
 * relative time, and turn a row into its meta line. Everything language-aware
 * comes from `i18n.ts`; nothing here hard-codes English or Chinese.
 */
import { copyFor, localeOf, type Lang } from "./i18n";

export interface FeatureRow {
	text: string;
	area?: string;
	details: string[];
	items: string[];
	records: number;
}

/**
 * Two columns, reading top-down then right: `01-06` on the left, `07-12` on the
 * right. An odd list leaves the right column one row shorter (never balances
 * mid-list), because the numbering has to stay monotonic when the columns stack
 * on a narrow screen.
 */
export function splitColumns<T>(rows: readonly T[]): [T[], T[]] {
	if (rows.length <= 1) return [[...rows], []];
	const half = Math.ceil(rows.length / 2);
	return [rows.slice(0, half), rows.slice(half)];
}

/** `2 min ago` / `2 分钟前`; a future or unparseable stamp reads as "just now". */
export function formatRelative(
	value: string | undefined,
	lang: Lang,
	now: number = Date.now(),
): string {
	const copy = copyFor(lang);
	const elapsed = now - Date.parse(value ?? "");
	if (!Number.isFinite(elapsed) || elapsed < 0) return copy.justNow;
	const minutes = Math.floor(elapsed / 60_000);
	if (minutes < 1) return copy.justNow;
	if (minutes < 60) return copy.minutesAgo(minutes);
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return copy.hoursAgo(hours);
	return copy.daysAgo(Math.floor(hours / 24));
}

/** `2026-12-08`, in local time; the same shape in both languages. */
export function isoDay(value: string): string | undefined {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return undefined;
	const pad = (part: number): string => String(part).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `2026-12-02 → 2026-12-08` for the records behind the round. */
export function roundSpan(records: ReadonlyArray<{ at?: string }>): string | undefined {
	const days = records
		.map((record) => (record.at === undefined ? undefined : isoDay(record.at)))
		.filter((day): day is string => day !== undefined)
		.sort();
	if (days.length === 0) return undefined;
	const first = days[0];
	const last = days[days.length - 1];
	return first === last ? first : `${first} → ${last}`;
}

/**
 * The items a round covers: the batch the summary names, else everything. This
 * mirrors `roundItems` on the server so the header numbers and the list agree.
 */
export function pickRoundItems<T extends { batch?: string }>(
	items: readonly T[],
	batch?: string,
): T[] {
	const inBatch = batch === undefined ? [] : items.filter((item) => item.batch === batch);
	return inBatch.length > 0 ? inBatch : [...items];
}

/** `PERMISSION · 4 records`; omitted entirely when the row cites nothing. */
export function featureMeta(feature: FeatureRow, lang: Lang): string | undefined {
	const area = feature.area?.trim();
	const records = feature.records > 0 ? copyFor(lang).records(feature.records) : undefined;
	if (area && records) return `${area.toUpperCase()} · ${records}`;
	if (area) return area.toUpperCase();
	return records;
}

/** `12-08` for the item badge. */
export function formatDay(value: string, lang: Lang): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleDateString(localeOf(lang), { month: "2-digit", day: "2-digit" });
}

/** Full local timestamp for the "accepted at" line. */
export function formatStamp(value: string, lang: Lang): string {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	return date.toLocaleString(localeOf(lang));
}
