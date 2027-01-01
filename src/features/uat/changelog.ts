/**
 * UAT Changelog tab — reading and appending the project's changelog files.
 *
 * Two conventions live side by side:
 *
 *   - single file (`CHANGELOG.md`): notes go under `## Unreleased` and the
 *     release script renames that heading to the version it publishes;
 *   - dev file (`CHANGELOG.dev.md`): notes are a flat bullet list the release
 *     script archives into a `## <version>` section at the top of
 *     `CHANGELOG.md` and deletes afterwards.
 *
 * The tab follows whichever the project has (`Unreleased` writes the dev file
 * when it exists, otherwise the `## Unreleased` section). Writing is
 * **append-only** and touches one of exactly two files: the rest of the bytes
 * in the document stay identical. Before writing, the file is read again — the
 * page's snapshot may be minutes old and another process may have appended in
 * between.
 */
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";

export const CHANGELOG_FILE = "CHANGELOG.md";
export const CHANGELOG_DEV_FILE = "CHANGELOG.dev.md";

export interface ChangelogEntry {
	/** Top-level line (without the leading marker): what changed, in Chinese. */
	zh: string;
	/** Indented sub-line: the same change in English. */
	en: string;
	/** Change-record ids this entry covers (the write ledger is keyed by them). */
	reports: string[];
}

export type ChangelogTarget = { kind: "unreleased" } | { kind: "version"; version: string };

export interface ChangelogUnreleasedView {
	exists: boolean;
	entries: string[];
}

export interface ChangelogVersionView {
	version: string;
	heading: string;
	entries: string[];
}

export interface ParsedChangelog {
	unreleased: ChangelogUnreleasedView;
	/** Document order (newest first in both conventions). */
	versions: ChangelogVersionView[];
}

export interface ChangelogFilesView {
	dev: { path: string; exists: boolean; entries: string[] };
	main: {
		path: string;
		exists: boolean;
		unreleased: ChangelogUnreleasedView;
		versions: ChangelogVersionView[];
	};
}

/** Prefix used in the payload; also the only two files this module may write. */
export type ChangelogFileName = typeof CHANGELOG_FILE | typeof CHANGELOG_DEV_FILE;

const SECTION_RE = /^##\s+(.+?)\s*$/;
const VERSION_IN_HEADING_RE = /\[?v?(\d+\.\d+\.\d+)\]?/;
const UNRELEASED_RE = /^unreleased\b/i;
const BULLET_RE = /^[-*]\s+\S/;
const CONTINUATION_RE = /^\s+\S/;

/** Error with a stable code the HTTP layer maps to a status. */
export class ChangelogWriteError extends Error {
	constructor(
		readonly code: "no-changelog" | "unknown-version" | "write-failed",
		message: string,
	) {
		super(message);
		this.name = "ChangelogWriteError";
	}
}

/** One bilingual entry as it appears in the changelog: two lines, no prefix. */
export function renderEntryLines(entry: { zh: string; en: string }): string[] {
	return [`- ${entry.zh}`, `  - ${entry.en}`];
}

/** Split a document into lines while remembering which EOL it used. */
function splitDocument(markdown: string): { lines: string[]; eol: string } {
	const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
	const lines = markdown.replace(/\r\n/g, "\n").split("\n");
	// A trailing newline yields one empty trailing element; drop it so "last
	// non-empty line" arithmetic stays honest.
	if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
	return { lines, eol };
}

interface SectionHeading {
	index: number;
	heading: string;
}

/**
 * Real `## ` headings only. A changelog can show an example release section in
 * a fenced code block; treating that example as a real heading would put it in
 * the version selector and, worse, make it a write target.
 */
function findSectionHeadings(lines: readonly string[]): SectionHeading[] {
	const headings: SectionHeading[] = [];
	let fence: { marker: string; length: number } | undefined;
	for (const [index, line] of lines.entries()) {
		const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
		if (match) {
			const run = match[1];
			const rest = match[2] ?? "";
			if (!fence) {
				fence = { marker: run[0], length: run.length };
			} else if (
				run[0] === fence.marker &&
				run.length >= fence.length &&
				rest.trim() === ""
			) {
				fence = undefined;
			}
			continue;
		}
		if (fence) continue;
		const heading = SECTION_RE.exec(line);
		if (heading) headings.push({ index, heading: heading[1] });
	}
	return headings;
}

/**
 * Bullet blocks inside `lines[start, end)`.
 *
 * A block starts at a top-level bullet and carries its indented sub-lines
 * (the English line of every note is one). HTML comments and prose inside the
 * section are ignored — they are not entries.
 */
function extractEntries(lines: readonly string[], start: number, end: number): string[] {
	const entries: string[] = [];
	let current: string[] | undefined;
	const flush = (): void => {
		if (!current) return;
		entries.push(current.join("\n").trimEnd());
		current = undefined;
	};
	for (let i = start; i < end; i += 1) {
		const line = lines[i];
		if (BULLET_RE.test(line)) {
			flush();
			current = [line.replace(/^[-*]\s+/, "")];
			continue;
		}
		if (current && CONTINUATION_RE.test(line)) {
			current.push(line);
			continue;
		}
		flush();
	}
	flush();
	return entries;
}

/** Parse `CHANGELOG.md`: the `Unreleased` section plus every `## <version>` section. */
export function parseChangelogMarkdown(markdown: string): ParsedChangelog {
	const { lines } = splitDocument(markdown);
	const headings = findSectionHeadings(lines);

	const result: ParsedChangelog = { unreleased: { exists: false, entries: [] }, versions: [] };
	for (const [position, heading] of headings.entries()) {
		const end = headings[position + 1]?.index ?? lines.length;
		if (UNRELEASED_RE.test(heading.heading)) {
			result.unreleased = {
				exists: true,
				entries: extractEntries(lines, heading.index + 1, end),
			};
			continue;
		}
		const version = VERSION_IN_HEADING_RE.exec(heading.heading);
		if (!version) continue;
		result.versions.push({
			version: version[1],
			heading: heading.heading,
			entries: extractEntries(lines, heading.index + 1, end),
		});
	}
	return result;
}

/** Parse `CHANGELOG.dev.md`: a flat bullet list; `#` / `>` lines are instructions, not entries. */
export function parseDevMarkdown(markdown: string): { entries: string[] } {
	const { lines } = splitDocument(markdown);
	return { entries: extractEntries(lines, 0, lines.length) };
}

/** Last line index inside `[start, end)` that is not blank; `start` when the section is empty. */
function lastNonEmptyIndex(lines: readonly string[], start: number, end: number): number {
	for (let i = end - 1; i > start; i -= 1) {
		if (lines[i].trim() !== "") return i;
	}
	return start;
}

/**
 * Insert `block` at the end of the section that starts at `headingIndex` and
 * ends before `end` (the next `## ` heading, or `lines.length`).
 *
 * Guarantees: bytes before the section and inside it are untouched; the block
 * follows the last non-empty line; a blank line separates it from the next
 * heading (unless it already is at EOF); the document ends with one newline.
 */
function insertAtSectionEnd(
	lines: readonly string[],
	headingIndex: number,
	end: number,
	block: readonly string[],
): string[] {
	const last = lastNonEmptyIndex(lines, headingIndex, end);
	const before = lines.slice(0, last + 1);
	const after = lines.slice(end);
	const previous = before[before.length - 1] ?? "";
	const previousIsEntry = BULLET_RE.test(previous) || CONTINUATION_RE.test(previous);
	const separator: string[] = [];
	// Adjacent bullets need no blank line; anything else (a heading alone, an
	// HTML comment, prose) gets one so the new block reads as its own list.
	if (last === headingIndex || !previousIsEntry) separator.push("");
	const inserted = [...separator, ...block];
	if (after.length === 0) {
		return [...before, ...inserted];
	}
	// `after[0]` is the next heading; normalize the gap above it to one blank line.
	return [...before, ...inserted, "", ...after];
}

/** Append entries to the `## Unreleased` section (creating it when absent). */
export function appendUnreleased(
	markdown: string,
	entries: ReadonlyArray<{ zh: string; en: string }>,
): string {
	const block = entries.flatMap(renderEntryLines);
	const { lines, eol } = splitDocument(markdown);
	const headings = findSectionHeadings(lines);
	const unreleasedAt = headings.findIndex((entry) => UNRELEASED_RE.test(entry.heading));
	let output: string[];
	if (unreleasedAt !== -1) {
		const start = headings[unreleasedAt].index;
		const end = headings[unreleasedAt + 1]?.index ?? lines.length;
		output = insertAtSectionEnd(lines, start, end, block);
	} else {
		// No `## Unreleased`: open it right before the first `## ` section, after
		// the document's title and intro prose (or at the top when there is no
		// section at all — an empty file gets the section as its first content).
		const first = headings[0]?.index;
		const section = ["## Unreleased", "", ...block];
		if (first === undefined) {
			output = [...lines, ...(lines.length > 0 && lines[lines.length - 1].trim() !== "" ? [""] : []), ...section];
		} else {
			const before = lines.slice(0, first);
			while (before.length > 0 && before[before.length - 1].trim() === "") before.pop();
			output = [...before, "", ...section, "", ...lines.slice(first)];
		}
	}
	return `${output.join(eol)}${eol}`;
}

/** Append entries to a `## <version>` section of `CHANGELOG.md`. */
export function appendToVersion(
	markdown: string,
	version: string,
	entries: ReadonlyArray<{ zh: string; en: string }>,
): string {
	const block = entries.flatMap(renderEntryLines);
	const { lines, eol } = splitDocument(markdown);
	const headings = findSectionHeadings(lines);
	const position = headings.findIndex((entry) => {
		const match = VERSION_IN_HEADING_RE.exec(entry.heading);
		return match?.[1] === version;
	});
	if (position === -1) {
		throw new ChangelogWriteError(
			"unknown-version",
			`CHANGELOG.md has no section for version ${version}.`,
		);
	}
	const start = headings[position].index;
	const end = headings[position + 1]?.index ?? lines.length;
	const output = insertAtSectionEnd(lines, start, end, block);
	return `${output.join(eol)}${eol}`;
}

/** Append a flat bullet list to the end of `CHANGELOG.dev.md` (instructions stay above). */
export function appendDevEntries(
	markdown: string,
	entries: ReadonlyArray<{ zh: string; en: string }>,
): string {
	const block = entries.flatMap(renderEntryLines);
	const { lines, eol } = splitDocument(markdown);
	const last = lastNonEmptyIndex(lines, -1, lines.length);
	const before = lines.slice(0, last + 1);
	const previous = before[before.length - 1] ?? "";
	const separator = before.length > 0 && !BULLET_RE.test(previous) ? [""] : [];
	const output = [...before, ...separator, ...block];
	return `${output.join(eol)}${eol}`;
}

/**
 * Read one of the two whitelisted files, but only while its real path stays
 * inside the project. A repository can carry a `CHANGELOG.md` symlink to an
 * arbitrary file; following it would both disclose that file to the page and
 * let Update overwrite it outside the permission boundary.
 */
function readProjectFile(root: string, name: ChangelogFileName): string | undefined {
	const file = join(root, name);
	if (!existsSync(file)) return undefined;
	try {
		const rootReal = realpathSync(root);
		const fileReal = realpathSync(file);
		const rel = relative(rootReal, fileReal);
		if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
			return undefined;
		}
		return readFileSync(fileReal, "utf8");
	} catch {
		return undefined;
	}
}

/** What the page shows (read-only preview) and what the work order hands the model. */
export function readChangelogFiles(root: string): ChangelogFilesView {
	const mainText = readProjectFile(root, CHANGELOG_FILE);
	const devText = readProjectFile(root, CHANGELOG_DEV_FILE);
	const main = mainText === undefined ? undefined : parseChangelogMarkdown(mainText);
	const dev = devText === undefined ? undefined : parseDevMarkdown(devText);
	return {
		dev: {
			path: CHANGELOG_DEV_FILE,
			exists: devText !== undefined,
			entries: dev?.entries ?? [],
		},
		main: {
			path: CHANGELOG_FILE,
			exists: mainText !== undefined,
			unreleased: main?.unreleased ?? { exists: false, entries: [] },
			versions: main?.versions ?? [],
		},
	};
}

export interface ChangelogWriteResult {
	file: ChangelogFileName;
	target: "unreleased" | "version";
	version?: string;
}

/**
 * Append entries to the resolved target file. Re-reads the file at write time
 * (never trusts a snapshot), writes only that file, and reports the path it
 * touched so the ledger event can name it.
 */
export function writeChangelogEntries(
	root: string,
	target: ChangelogTarget,
	entries: ReadonlyArray<{ zh: string; en: string }>,
): ChangelogWriteResult {
	if (entries.length === 0) {
		throw new ChangelogWriteError("write-failed", "no entries to write");
	}
	const mainPath = join(root, CHANGELOG_FILE);
	const devPath = join(root, CHANGELOG_DEV_FILE);
	const mainText = readProjectFile(root, CHANGELOG_FILE);
	const devText = readProjectFile(root, CHANGELOG_DEV_FILE);

	if (mainText === undefined && devText === undefined) {
		throw new ChangelogWriteError(
			"no-changelog",
			`Neither ${CHANGELOG_FILE} nor ${CHANGELOG_DEV_FILE} exists in this project.`,
		);
	}

	try {
		if (target.kind === "version") {
			if (mainText === undefined) {
				throw new ChangelogWriteError(
					"unknown-version",
					`${CHANGELOG_FILE} does not exist, so version ${target.version} cannot be targeted.`,
				);
			}
			const next = appendToVersion(mainText, target.version, entries);
			writeFileSync(mainPath, next, "utf8");
			return { file: CHANGELOG_FILE, target: "version", version: target.version };
		}
		// `Unreleased` follows the project's convention: the dev file when it
		// exists (it is the staging area the release script archives from),
		// otherwise the `## Unreleased` section of CHANGELOG.md.
		if (devText !== undefined) {
			const next = appendDevEntries(devText, entries);
			writeFileSync(devPath, next, "utf8");
			return { file: CHANGELOG_DEV_FILE, target: "unreleased" };
		}
		const next = appendUnreleased(mainText ?? "", entries);
		writeFileSync(mainPath, next, "utf8");
		return { file: CHANGELOG_FILE, target: "unreleased" };
	} catch (error) {
		if (error instanceof ChangelogWriteError) throw error;
		throw new ChangelogWriteError(
			"write-failed",
			error instanceof Error ? error.message : String(error),
		);
	}
}

/** Existing file text for the work order, truncated with a marker. */
export function describeExistingChangelog(root: string, limit: number): string {
	const parts: string[] = [];
	for (const name of [CHANGELOG_FILE, CHANGELOG_DEV_FILE] as const) {
		const text = readProjectFile(root, name);
		if (text === undefined) continue;
		const clipped =
			text.length > limit
				? `${text.slice(0, limit)}\n… (truncated at ${limit} characters)`
				: text;
		parts.push(`--- ${name} ---\n${clipped.trimEnd()}`);
	}
	return parts.length === 0 ? "(no changelog files in this project)" : parts.join("\n\n");
}
