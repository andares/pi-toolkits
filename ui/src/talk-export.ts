/**
 * `/ask-talk` → markdown download.
 *
 * The page can annotate a reply but until now it could only be taken away by
 * selecting text in the browser, which loses code fences and table alignment on
 * anything long. Everything needed is already on the page — block sources,
 * notes, the composer draft, the session title, the model and the timestamp — so
 * the export is a pure string build, not a server route: the port closes after
 * Continue, manual close and `/reload`, and the tab outlives all three.
 *
 * The one deliberate deviation from the original reply is whitespace BETWEEN
 * blocks: they are joined with a single blank line, so a reply that used two (or
 * a heading glued to its body) comes out normalized. Rendering is identical and
 * every block's own bytes — fences and blank lines inside them included — are
 * untouched. Rebuilding byte-for-byte would mean sending the whole reply
 * alongside the blocks and searching for each block inside it, which buys
 * nothing but blank-line counts.
 */
import { translate, type Lang } from "./i18n";

/** A block as the exporter needs it: id for the note lookup, source for the text. */
export interface ExportBlock {
	id: string;
	/** Raw markdown. Absent only if a caller hands us something older than the export. */
	markdown?: string;
}

export interface TalkExportInput {
	lang: Lang;
	/** Session title; the page's own "untitled" label is used when absent. */
	title?: string;
	model?: string;
	/** ISO timestamp of the reply itself, not of the click. */
	at: string;
	/** Character count as the page displays it. */
	chars: number;
	blocks: readonly ExportBlock[];
	notes: Record<string, string>;
	draft: string;
}

/** Chinese writes `模型：值`, English writes `Model: value`. */
const LABEL_SEPARATOR: Record<Lang, string> = { en: ": ", zh: "：" };

/** Placeholder for a value the session never recorded, matching the page's own dash. */
const MISSING = "—";

const META_SEPARATOR = " · ";

function label(lang: Lang, key: Parameters<typeof translate>[1]): string {
	return `${translate(lang, key)}${LABEL_SEPARATOR[lang]}`;
}

function pad(value: number, width = 2): string {
	return String(value).padStart(width, "0");
}

/**
 * The moment used for both the header stamp and the file name.
 *
 * Old session entries have no `timestamp`, so `at` can be missing or
 * unparsable; falling back to "now" keeps the file name from becoming
 * `ask-talk-NaN-NaN.md` instead of inventing a date.
 */
function resolveMoment(at: string, now: Date): Date {
	const parsed = new Date(at);
	return Number.isNaN(parsed.getTime()) ? now : parsed;
}

function stamp(date: Date): string {
	return (
		`${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
		`${pad(date.getHours())}:${pad(date.getMinutes())}`
	);
}

/** Local `YYYY-MM-DD HH:mm` — what the header shows. */
export function formatStamp(at: string, now: Date = new Date()): string {
	return stamp(resolveMoment(at, now));
}

/**
 * `ask-talk-2026-12-09-1530.md`.
 *
 * The reply's own timestamp, not the click's: downloading the same reply twice
 * gives the same name and the same content, and the name matches the header.
 */
export function exportFilename(at: string, now: Date = new Date()): string {
	const date = resolveMoment(at, now);
	return `ask-talk-${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-` +
		`${pad(date.getHours())}${pad(date.getMinutes())}.md`;
}

/** A note as a blockquote, one `> ` per line so multi-line notes stay one quote. */
function quote(lang: Lang, note: string): string {
	const lines = note.split(/\r?\n/);
	const [first = "", ...rest] = lines;
	const head = `> **${translate(lang, "exportNoteLabel")}**${LABEL_SEPARATOR[lang]}${first}`;
	// A blank line inside a quote is `>` alone; a trailing space there would be
	// stripped by editors and reflow the quote on the next edit.
	const tail = rest.map((line) => (line.trim() === "" ? ">" : `> ${line}`));
	return [head, ...tail].join("\n");
}

/** Every note that will actually appear in the file, in document order. */
function noteCount(blocks: readonly ExportBlock[], notes: Record<string, string>): number {
	let count = 0;
	for (const block of blocks) {
		const note = notes[block.id];
		if (typeof note === "string" && note.trim() !== "") count += 1;
	}
	return count;
}

/**
 * The file: header, `---`, the reply with each note right after its block, and
 * the composer draft when it is not empty.
 */
export function buildTalkMarkdown(input: TalkExportInput, now: Date = new Date()): string {
	const { lang } = input;
	const title = input.title?.trim() || translate(lang, "talkUntitled");
	const model = input.model?.trim() || MISSING;
	const blocks = input.blocks.filter((block) => (block.markdown ?? "").trim() !== "");

	const meta = [
		`- ${label(lang, "exportModel")}${model}`,
		`- ${label(lang, "exportTime")}${formatStamp(input.at, now)}`,
		`- ${label(lang, "exportChars")}${input.chars}` +
			`${META_SEPARATOR}${label(lang, "exportBlocks")}${blocks.length}` +
			`${META_SEPARATOR}${label(lang, "exportNotes")}${noteCount(blocks, input.notes)}`,
	].join("\n");

	const parts: string[] = [`# ${title}`, meta, "---"];

	for (const block of blocks) {
		parts.push((block.markdown ?? "").trimEnd());
		const note = input.notes[block.id];
		if (typeof note === "string" && note.trim() !== "") parts.push(quote(lang, note.trimEnd()));
	}

	const draft = input.draft.trim();
	if (draft !== "") parts.push(`## ${translate(lang, "exportDraftTitle")}\n\n${draft}`);

	// One blank line between segments, exactly one newline at the end.
	return `${parts.join("\n\n")}\n`;
}

/**
 * Hand the file to the browser's download machinery.
 *
 * The only DOM-touching function in this module, so everything above can be
 * tested in node. The anchor is attached because Firefox ignores a click on a
 * detached one, and the object URL is released late because revoking it before
 * the download starts cancels the file in some browsers.
 */
export function downloadMarkdown(filename: string, text: string): void {
	const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
