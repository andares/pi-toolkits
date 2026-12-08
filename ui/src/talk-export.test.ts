import { describe, expect, it } from "vitest";
import { buildTalkMarkdown, exportFilename, formatStamp } from "./talk-export";

/** Local wall-clock → ISO → back again, so assertions hold in any timezone. */
const LOCAL = new Date(2026, 11, 9, 15, 30).toISOString();

const BLOCKS = [
	{ id: "h1#0", markdown: "## Alpha" },
	{ id: "t1#0", markdown: "正文……" },
	{ id: "h2#0", markdown: "## Beta" },
	{ id: "t2#0", markdown: "第二段" },
];

function build(overrides: Partial<Parameters<typeof buildTalkMarkdown>[0]> = {}): string {
	return buildTalkMarkdown(
		{
			lang: "zh",
			title: "会话标题",
			model: "claude-sonnet-4",
			at: LOCAL,
			chars: 4213,
			blocks: BLOCKS,
			notes: {},
			draft: "",
			...overrides,
		},
		new Date(2026, 11, 9, 16, 0),
	);
}

describe("formatStamp", () => {
	it("renders local wall-clock time, zero padded", () => {
		expect(formatStamp(new Date(2026, 0, 2, 3, 4).toISOString())).toBe("2026-01-02 03:04");
		expect(formatStamp(LOCAL)).toBe("2026-12-09 15:30");
	});

	it("falls back to now when the host recorded no usable timestamp", () => {
		const now = new Date(2026, 5, 1, 9, 5);
		expect(formatStamp("", now)).toBe("2026-06-01 09:05");
		expect(formatStamp("not-a-date", now)).toBe("2026-06-01 09:05");
	});
});

describe("exportFilename", () => {
	it("names the file after the reply, not after the click", () => {
		expect(exportFilename(LOCAL)).toBe("ask-talk-2026-12-09-1530.md");
		expect(exportFilename(new Date(2026, 0, 2, 0, 7).toISOString())).toBe("ask-talk-2026-01-02-0007.md");
	});

	it("does not invent a NaN name for a missing timestamp", () => {
		expect(exportFilename("", new Date(2026, 5, 1, 9, 5))).toBe("ask-talk-2026-06-01-0905.md");
	});
});

describe("buildTalkMarkdown header", () => {
	it("writes the Chinese header and the reply, blank lines fixed", () => {
		expect(
			build({
				notes: { "t1#0": "这里应该改" },
			}),
		).toBe(
			[
				"# 会话标题",
				"",
				"- 模型：claude-sonnet-4",
				"- 时间：2026-12-09 15:30",
				"- 字符：4213 · 块：4 · 批注：1",
				"",
				"---",
				"",
				"## Alpha",
				"",
				"正文……",
				"",
				"> **批注**：这里应该改",
				"",
				"## Beta",
				"",
				"第二段",
				"",
			].join("\n"),
		);
	});

	it("follows the page language for the labels only", () => {
		const text = build({ lang: "en", title: "Refactor the parser" });
		expect(text).toContain("# Refactor the parser");
		expect(text).toContain("- Model: claude-sonnet-4");
		expect(text).toContain("- Time: 2026-12-09 15:30");
		expect(text).toContain("- Characters: 4213 · Blocks: 4 · Notes: 0");
		// The reply is never translated.
		expect(text).toContain("正文……");
	});

	it("uses the page's own placeholders when nothing was recorded", () => {
		const text = build({ title: undefined, model: undefined });
		expect(text.startsWith("# 未命名会话\n")).toBe(true);
		expect(text).toContain("- 模型：—");
	});

	it("keeps the character count the page showed instead of recounting", () => {
		expect(build({ chars: 7 })).toContain("- 字符：7 ·");
	});

	it("uses the click moment when the timestamp is unusable", () => {
		expect(build({ at: "" })).toContain("- 时间：2026-12-09 16:00");
	});
});

describe("buildTalkMarkdown notes", () => {
	it("puts each note right after the block it annotates", () => {
		const lines = build({ notes: { "t2#0": "第二段有问题" } }).split("\n");
		const note = lines.indexOf("> **批注**：第二段有问题");
		expect(lines[note - 2]).toBe("第二段");
		expect(lines[note - 1]).toBe("");
		// Nothing else got a quote.
		expect(lines.filter((line) => line.startsWith(">"))).toHaveLength(1);
	});

	it("keeps a multi-line note inside one quote", () => {
		expect(build({ notes: { "t1#0": "第一行\n第二行\n\n第四行" } })).toContain(
			["", "> **批注**：第一行", "> 第二行", ">", "> 第四行", ""].join("\n"),
		);
	});

	it("counts only notes that reach the file", () => {
		const text = build({ notes: { "t1#0": "真的", "t2#0": "   ", "gone#0": "不属于这条回复" } });
		expect(text).toContain("· 批注：1");
		expect(text).not.toContain("不属于这条回复");
		expect(text).not.toContain("> **批注**：   ");
	});

	it("leaves no quote at all when there is nothing to say", () => {
		const text = build();
		expect(text).not.toContain(">");
		expect(text).toContain("· 批注：0");
	});
});

describe("buildTalkMarkdown draft", () => {
	it("appends the composer draft as its own section", () => {
		expect(build({ draft: "再看一下第二段" })).toMatch(/\n\n## 我的补充\n\n再看一下第二段\n$/);
		expect(build({ draft: "再看一下第二段", lang: "en" })).toContain("## My message");
	});

	it("writes no section for an empty or blank draft", () => {
		expect(build({ draft: "" })).not.toContain("我的补充");
		expect(build({ draft: "  \n " })).not.toContain("我的补充");
	});
});

describe("buildTalkMarkdown body", () => {
	it("keeps block order and skips blocks that carry no source", () => {
		const text = build({
			blocks: [
				{ id: "a#0", markdown: "first" },
				{ id: "b#0", markdown: "   " },
				{ id: "c#0", markdown: undefined },
				{ id: "d#0", markdown: "second" },
			],
		});
		expect(text.indexOf("first")).toBeLessThan(text.indexOf("second"));
		expect(text).toContain("· 块：2 ·");
	});

	it("reproduces a fenced block byte for byte, inner blank line included", () => {
		const fence = ["```js", "const a = 1;", "", "const b = 2;", "```"].join("\n");
		const text = build({ blocks: [{ id: "c#0", markdown: fence }] });
		expect(text).toContain(`\n\n${fence}\n`);
	});

	it("ends with exactly one newline", () => {
		expect(build().endsWith("\n")).toBe(true);
		expect(build().endsWith("\n\n")).toBe(false);
	});
});
