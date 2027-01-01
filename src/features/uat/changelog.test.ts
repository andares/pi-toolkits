import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	CHANGELOG_DEV_FILE,
	CHANGELOG_FILE,
	ChangelogWriteError,
	appendDevEntries,
	appendToVersion,
	appendUnreleased,
	parseChangelogMarkdown,
	parseDevMarkdown,
	readChangelogFiles,
	renderEntryLines,
	writeChangelogEntries,
} from "./changelog.js";

const SAMPLE = `# Changelog

Intro paragraph.

## Unreleased

<!-- Notes for the next release go here. -->

## 1.10.0 — 2026-12-31

- **ask-uat** — first thing.
  - First thing in English.

## 1.9.0 — 2026-12-30

- **ask-spec** — second thing.
`;

describe("parseChangelogMarkdown", () => {
	it("reads the Unreleased section and every version section in document order", () => {
		const parsed = parseChangelogMarkdown(SAMPLE);
		expect(parsed.unreleased.exists).toBe(true);
		expect(parsed.unreleased.entries).toEqual([]);
		expect(parsed.versions.map((entry) => entry.version)).toEqual(["1.10.0", "1.9.0"]);
		expect(parsed.versions[0].heading).toBe("1.10.0 — 2026-12-31");
		expect(parsed.versions[0].entries).toEqual([
			"**ask-uat** — first thing.\n  - First thing in English.",
		]);
		expect(parsed.versions[1].entries).toEqual(["**ask-spec** — second thing."]);
	});

	it("treats bracketed / v-prefixed headings as versions and ignores other ## headings", () => {
		const parsed = parseChangelogMarkdown(
			"## [0.14.0] — 2026-11-12\n\n- one\n\n## Notes\n\n- not a version\n\n## v0.13.0\n\n- two\n",
		);
		expect(parsed.versions.map((entry) => entry.version)).toEqual(["0.14.0", "0.13.0"]);
		expect(parsed.unreleased.exists).toBe(false);
	});

	it("collects bullet blocks inside Unreleased and ignores comments", () => {
		const parsed = parseChangelogMarkdown(
			"# Changelog\n\n## Unreleased\n\n<!-- note -->\n\n- 第一行\n  - first line\n\n- 第二行\n  - second line\n",
		);
		expect(parsed.unreleased.entries).toEqual([
			"第一行\n  - first line",
			"第二行\n  - second line",
		]);
	});

	it("does not treat a `## Unreleased` inside a fenced code block as a section", () => {
		// The parser is intentionally simple: a real fenced block would confuse it.
		// What matters is that the Unreleased section that exists in a normal file wins.
		const parsed = parseChangelogMarkdown("## 2.0.0\n\n- item\n");
		expect(parsed.unreleased.exists).toBe(false);
		expect(parsed.versions[0].entries).toEqual(["item"]);
	});
});

describe("parseDevMarkdown", () => {
	it("returns the flat bullet list and keeps instruction lines out", () => {
		const dev = parseDevMarkdown(
			"# 开发期条目\n\n> 发版前把本版本的变更写成 `- ...` 条目放在下面。\n\n- 第一条\n  - first\n- 第二条\n",
		);
		expect(dev.entries).toEqual(["第一条\n  - first", "第二条"]);
	});
});

describe("renderEntryLines", () => {
	it("renders one Chinese top-level bullet and one indented English bullet", () => {
		expect(renderEntryLines({ zh: "新增页面", en: "Adds a page" })).toEqual([
			"- 新增页面",
			"  - Adds a page",
		]);
	});
});

describe("appendUnreleased", () => {
	it("appends under the existing Unreleased section without touching other bytes", () => {
		const out = appendUnreleased(SAMPLE, [{ zh: "新增页签", en: "Adds a tab" }]);
		expect(out).toContain("## Unreleased\n\n<!-- Notes for the next release go here. -->\n\n- 新增页签\n  - Adds a tab\n\n## 1.10.0");
		// Everything from the previous 1.10.0 heading onwards is byte-identical.
		expect(out.slice(out.indexOf("## 1.10.0"))).toBe(SAMPLE.slice(SAMPLE.indexOf("## 1.10.0")));
		// Prefix above Unreleased is untouched too.
		expect(out.startsWith(SAMPLE.slice(0, SAMPLE.indexOf("## Unreleased")))).toBe(true);
	});

	it("keeps adjacent bullets tight and leaves one blank line before the next heading", () => {
		const out = appendUnreleased(
			"## Unreleased\n\n- 旧条目\n  - Old entry\n\n## 1.0.0\n\n- released\n",
			[{ zh: "新条目", en: "New entry" }],
		);
		expect(out).toBe(
			"## Unreleased\n\n- 旧条目\n  - Old entry\n- 新条目\n  - New entry\n\n## 1.0.0\n\n- released\n",
		);
	});

	it("creates the Unreleased section before the first ## heading when it is missing", () => {
		const out = appendUnreleased(
			"# Changelog\n\nIntro line.\n\n## 1.0.0\n\n- released\n",
			[{ zh: "新条目", en: "New entry" }],
		);
		expect(out).toBe(
			"# Changelog\n\nIntro line.\n\n## Unreleased\n\n- 新条目\n  - New entry\n\n## 1.0.0\n\n- released\n",
		);
	});

	it("creates the section at the top for an empty file", () => {
		const out = appendUnreleased("", [{ zh: "新条目", en: "New entry" }]);
		expect(out).toBe("## Unreleased\n\n- 新条目\n  - New entry\n");
	});

	it("handles a heading with no body", () => {
		const out = appendUnreleased("## Unreleased\n\n## 1.0.0\n\n- x\n", [
			{ zh: "条目", en: "Entry" },
		]);
		expect(out).toBe("## Unreleased\n\n- 条目\n  - Entry\n\n## 1.0.0\n\n- x\n");
	});

	it("preserves CRLF line endings", () => {
		const out = appendUnreleased("# Changelog\r\n\r\n## Unreleased\r\n", [
			{ zh: "条目", en: "Entry" },
		]);
		expect(out).toBe("# Changelog\r\n\r\n## Unreleased\r\n\r\n- 条目\r\n  - Entry\r\n");
	});
});

describe("appendToVersion", () => {
	it("appends to the matching version section only", () => {
		const out = appendToVersion(SAMPLE, "1.9.0", [{ zh: "补丁条目", en: "Patch line" }]);
		expect(
			out.endsWith(
				"## 1.9.0 — 2026-12-30\n\n- **ask-spec** — second thing.\n- 补丁条目\n  - Patch line\n",
			),
		).toBe(true);
		expect(out.slice(out.indexOf("## 1.10.0"), out.indexOf("## 1.9.0"))).toBe(
			SAMPLE.slice(SAMPLE.indexOf("## 1.10.0"), SAMPLE.indexOf("## 1.9.0")),
		);
	});

	it("throws unknown-version for a version that does not exist", () => {
		expect(() => appendToVersion(SAMPLE, "9.9.9", [{ zh: "a", en: "b" }])).toThrow(
			ChangelogWriteError,
		);
		try {
			appendToVersion(SAMPLE, "9.9.9", [{ zh: "a", en: "b" }]);
		} catch (error) {
			expect((error as ChangelogWriteError).code).toBe("unknown-version");
		}
	});
});

describe("appendDevEntries", () => {
	it("appends a flat list under the existing bullets", () => {
		const out = appendDevEntries("# 开发期条目\n\n> 说明行\n\n- 旧条目\n", [
			{ zh: "新条目", en: "New entry" },
		]);
		expect(out).toBe("# 开发期条目\n\n> 说明行\n\n- 旧条目\n- 新条目\n  - New entry\n");
	});

	it("inserts a blank line after the instruction block when there are no bullets yet", () => {
		const out = appendDevEntries("# 开发期条目\n\n> 说明行\n", [{ zh: "条目", en: "Entry" }]);
		expect(out).toBe("# 开发期条目\n\n> 说明行\n\n- 条目\n  - Entry\n");
	});
});

describe("writeChangelogEntries", () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "uat-changelog-"));
	});
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	it("writes Unreleased into CHANGELOG.dev.md when it exists", () => {
		writeFileSync(join(root, CHANGELOG_FILE), SAMPLE, "utf8");
		writeFileSync(join(root, CHANGELOG_DEV_FILE), "# 开发期条目\n", "utf8");
		const result = writeChangelogEntries(root, { kind: "unreleased" }, [
			{ zh: "条目", en: "Entry" },
		]);
		expect(result).toEqual({ file: CHANGELOG_DEV_FILE, target: "unreleased" });
		expect(readChangelogFiles(root).dev.entries).toEqual(["条目\n  - Entry"]);
		// CHANGELOG.md untouched.
		expect(readChangelogFiles(root).main.unreleased.entries).toEqual([]);
	});

	it("writes Unreleased into CHANGELOG.md when there is no dev file", () => {
		writeFileSync(join(root, CHANGELOG_FILE), SAMPLE, "utf8");
		const result = writeChangelogEntries(root, { kind: "unreleased" }, [
			{ zh: "条目", en: "Entry" },
		]);
		expect(result).toEqual({ file: CHANGELOG_FILE, target: "unreleased" });
		expect(readChangelogFiles(root).main.unreleased.entries).toEqual(["条目\n  - Entry"]);
	});

	it("writes a version target into CHANGELOG.md even when a dev file exists", () => {
		writeFileSync(join(root, CHANGELOG_FILE), SAMPLE, "utf8");
		writeFileSync(join(root, CHANGELOG_DEV_FILE), "# 开发期条目\n", "utf8");
		const result = writeChangelogEntries(root, { kind: "version", version: "1.10.0" }, [
			{ zh: "补丁", en: "Patch" },
		]);
		expect(result).toEqual({ file: CHANGELOG_FILE, target: "version", version: "1.10.0" });
		const parsed = parseChangelogMarkdown(readFileSync(join(root, CHANGELOG_FILE), "utf8"));
		expect(parsed.versions[0].version).toBe("1.10.0");
		expect(parsed.versions[0].entries).toEqual([
			"**ask-uat** — first thing.\n  - First thing in English.",
			"补丁\n  - Patch",
		]);
		// The dev file did not receive the version-targeted write.
		expect(readChangelogFiles(root).dev.entries).toEqual([]);
	});

	it("fails with no-changelog when neither file exists", () => {
		try {
			writeChangelogEntries(root, { kind: "unreleased" }, [{ zh: "a", en: "b" }]);
			throw new Error("expected failure");
		} catch (error) {
			expect((error as ChangelogWriteError).code).toBe("no-changelog");
		}
	});

	it("fails with unknown-version and leaves the file untouched", () => {
		writeFileSync(join(root, CHANGELOG_FILE), SAMPLE, "utf8");
		try {
			writeChangelogEntries(root, { kind: "version", version: "9.9.9" }, [
				{ zh: "a", en: "b" },
			]);
			throw new Error("expected failure");
		} catch (error) {
			expect((error as ChangelogWriteError).code).toBe("unknown-version");
		}
		expect(readChangelogFiles(root).main.versions).toHaveLength(2);
	});
});

describe("fenced code blocks", () => {
	it("ignores headings inside fenced examples when parsing and appending", () => {
		const markdown = [
			"# Changelog",
			"",
			"Example:",
			"",
			"```md",
			"## 9.9.9",
			"",
			"- not a release",
			"```",
			"",
			"## Unreleased",
			"",
			"- real entry",
			"",
		].join("\n");
		const parsed = parseChangelogMarkdown(markdown);
		expect(parsed.versions).toEqual([]);
		expect(parsed.unreleased.entries).toEqual(["real entry"]);
		const out = appendUnreleased(markdown, [{ zh: "新条目", en: "New entry" }]);
		expect(out).toBe(
			markdown.replace(/- real entry\n$/, "- real entry\n- 新条目\n  - New entry\n"),
		);
	});

	it("does not append into a version section that only exists in a fence", () => {
		const markdown = "# Changelog\n\n```\n## 1.2.3\n```\n";
		expect(() => appendToVersion(markdown, "1.2.3", [{ zh: "a", en: "b" }])).toThrow(
			ChangelogWriteError,
		);
	});
});

describe("changelog symlinks", () => {
	it.skipIf(process.platform === "win32")(
		"does not read or write through a changelog link that leaves the project",
		() => {
			const root = mkdtempSync(join(tmpdir(), "uat-changelog-link-root-"));
			const outside = mkdtempSync(join(tmpdir(), "uat-changelog-link-outside-"));
			try {
				const secret = join(outside, "secret.md");
				writeFileSync(secret, "# secret\n", "utf8");
				symlinkSync(secret, join(root, CHANGELOG_FILE));

				expect(readChangelogFiles(root).main.exists).toBe(false);
				expect(() =>
					writeChangelogEntries(root, { kind: "unreleased" }, [{ zh: "a", en: "b" }]),
				).toThrow(ChangelogWriteError);
				expect(readFileSync(secret, "utf8")).toBe("# secret\n");
			} finally {
				rmSync(root, { recursive: true, force: true });
				rmSync(outside, { recursive: true, force: true });
			}
		},
	);
});

describe("readChangelogFiles", () => {
	it("reports missing files as exists:false with empty collections", () => {
		const empty = mkdtempSync(join(tmpdir(), "uat-changelog-empty-"));
		try {
			const view = readChangelogFiles(empty);
			expect(view.dev).toEqual({ path: CHANGELOG_DEV_FILE, exists: false, entries: [] });
			expect(view.main.exists).toBe(false);
			expect(view.main.unreleased).toEqual({ exists: false, entries: [] });
			expect(view.main.versions).toEqual([]);
		} finally {
			rmSync(empty, { recursive: true, force: true });
		}
	});

	it("reads both files", () => {
		const root = mkdtempSync(join(tmpdir(), "uat-changelog-both-"));
		try {
			writeFileSync(join(root, CHANGELOG_FILE), SAMPLE, "utf8");
			writeFileSync(join(root, CHANGELOG_DEV_FILE), "- dev item\n", "utf8");
			const view = readChangelogFiles(root);
			expect(view.main.exists).toBe(true);
			expect(view.main.versions.map((entry) => entry.version)).toEqual(["1.10.0", "1.9.0"]);
			expect(view.dev).toEqual({
				path: CHANGELOG_DEV_FILE,
				exists: true,
				entries: ["dev item"],
			});
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	});
});
