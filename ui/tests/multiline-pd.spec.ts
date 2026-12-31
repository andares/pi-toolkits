import { expect, test, type Page } from "@playwright/test";

/**
 * The editor integration, measured in a real browser.
 *
 * Every case here failed (or was unmeasurable) before the swap: the old fields
 * were `<textarea>`s, so "which element holds the text" and "how tall is the
 * clickable area" both changed. Assertions are therefore about **geometry and
 * request bodies**, not about the widget existing.
 */

/** The editor host for a given surface. */
const HOST = {
	specNote: ".editor pd-editor",
	talkNote: ".editor pd-editor.note-input",
	composer: "pd-editor.composer-input",
	uatNote: "pd-editor.reject-input",
} as const;

interface Box {
	hostHeight: number;
	innerHeight: number;
	innerClientHeight: number;
	innerScrollHeight: number;
	lineHeight: number;
	paddingTop: number;
	valueLength: number;
}

/** Measure both boxes: the host is what the user sees, the textarea is what scrolls. */
async function measure(page: Page, selector: string): Promise<Box | null> {
	return page.evaluate((sel) => {
		const host = document.querySelector(sel) as
			| (HTMLElement & { editor?: { textarea: HTMLTextAreaElement } })
			| null;
		const ta = host?.editor?.textarea;
		if (!host || !ta) return null;
		const style = getComputedStyle(ta);
		return {
			hostHeight: host.getBoundingClientRect().height,
			innerHeight: ta.getBoundingClientRect().height,
			innerClientHeight: ta.clientHeight,
			innerScrollHeight: ta.scrollHeight,
			lineHeight: Number.parseFloat(style.lineHeight),
			paddingTop: Number.parseFloat(style.paddingTop),
			valueLength: ta.value.length,
		};
	}, selector);
}

/** Focus the inner textarea without depending on click coordinates. */
async function focus(page: Page, selector: string): Promise<void> {
	await page.evaluate((sel) => {
		const host = document.querySelector(sel) as
			| (HTMLElement & { editor?: { focus(): void } })
			| null;
		host?.editor?.focus();
	}, selector);
}

/** Replace the whole value through the real input path (one input event). */
async function typeInto(page: Page, selector: string, text: string): Promise<void> {
	await focus(page, selector);
	await page.keyboard.insertText(text);
}

/** 原生 textarea 的真实值（不是 signal，也不是高亮 HTML）。 */
async function innerValue(page: Page, selector: string): Promise<string> {
	return page.evaluate((sel) => {
		const host = document.querySelector(sel) as
			| (HTMLElement & { editor?: { textarea: HTMLTextAreaElement } })
			| null;
		return host?.editor?.textarea.value ?? "";
	}, selector);
}

/** placeholder 的实际观感与拼写检查开关。 */
async function presentation(page: Page, selector: string) {
	return page.evaluate((sel) => {
		const host = document.querySelector(sel) as
			| (HTMLElement & {
					shadowRoot: ShadowRoot;
					editor?: { textarea: HTMLTextAreaElement };
			  })
			| null;
		const layer = host?.shadowRoot.querySelector(".pd-placeholder");
		if (!layer) return { color: "", opacity: "", spellcheck: false };
		const style = getComputedStyle(layer);
		return {
			color: style.color,
			opacity: style.opacity,
			spellcheck: host?.editor?.textarea.spellcheck ?? false,
		};
	}, selector);
}

async function requests(page: Page, path: string) {
	const all = await page.evaluate(
		async () => (await (await fetch("/__requests")).json()) as Array<{ path: string; body: unknown }>,
	);
	return all.filter((entry) => entry.path === path);
}

test.beforeEach(async ({ page }) => {
	// 先清 mock 状态再导航：页面在 mount 时就 fetch /api/state。
	await page.request.get("/__reset");
	await page.goto("/spec/?t=mock");
});

test("spec 批注：换成 pd-editor，几何与焦点态不变", async ({ page }) => {
	await page.locator(".block").first().locator("button.add").click();
	await expect(page.locator(HOST.specNote)).toBeVisible();

	const box = (await measure(page, HOST.specNote))!;
	// CSS 的 62px 现在是宿主高度；内部输入区必须铺满，而不是只占一行
	expect(box.hostHeight).toBeCloseTo(62, 0);
	expect(box.innerClientHeight).toBeGreaterThan(56);
	// padding 走引擎 styles：10px 12px，不是写在外层
	expect(box.paddingTop).toBeCloseTo(10, 0);

	const ring = await page.evaluate((sel) => {
		const host = document.querySelector(sel) as HTMLElement;
		return getComputedStyle(host).outlineStyle;
	}, HOST.specNote);
	// 引擎自己的焦点环已关，宿主的 box-shadow 才是唯一焦点提示
	expect(ring).toBe("none");

	const appearance = await presentation(page, HOST.specNote);
	expect(appearance.color).toBe("rgb(117, 117, 117)");
	expect(appearance.opacity).toBe("1");
	expect(appearance.spellcheck).toBe(true);

	await typeInto(page, HOST.specNote, "任务: 用 pd 写批注");
	// PD 高亮真的跑起来了（token 在 shadow 里的高亮层）
	const tokens = await page.evaluate((sel) => {
		const host = document.querySelector(sel) as HTMLElement & { shadowRoot: ShadowRoot };
		return host.shadowRoot.querySelectorAll("pre.pd-highlight .pd-key").length;
	}, HOST.specNote);
	expect(tokens).toBeGreaterThan(0);
});

test("spec 批注：保存提交的是原始文本，不是高亮 HTML", async ({ page }) => {
	await page.locator(".block").first().locator("button.add").click();
	await typeInto(page, HOST.specNote, "任务: 只提交原文");
	await page.locator(".editor-actions button.primary").click();

	const saved = await requests(page, "/api/annotate");
	expect(saved).toHaveLength(1);
	const payload = saved[0].body as {
		annotations: {
			global: Array<{ comment: string }>;
			blocks: Array<{ annotations: Array<{ comment: string }> }>;
		};
	};
	const annotations = payload.annotations;
	const comment =
		annotations.blocks[0]?.annotations[0]?.comment ?? annotations.global[0]?.comment ?? "";
	expect(comment).toBe("任务: 只提交原文");
	expect(comment).not.toContain("<span");
});

test("spec 批注：手动拖拽后输入区一起变高", async ({ page }) => {
	await page.locator(".block").first().locator("button.add").click();
	const host = page.locator(HOST.specNote);
	// 等首帧布局稳定再量，否则拖拽会和引擎的初始测量撞车。
	await expect
		.poll(async () => (await measure(page, HOST.specNote))?.innerClientHeight ?? 0)
		.toBeGreaterThan(56);
	const before = (await measure(page, HOST.specNote))!;

	const box = (await host.boundingBox())!;
	await page.mouse.move(box.x + box.width - 3, box.y + box.height - 3);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width - 3, box.y + box.height + 60, { steps: 8 });
	await page.mouse.up();

	await expect
		.poll(async () => (await measure(page, HOST.specNote))?.innerClientHeight ?? 0)
		.toBeGreaterThan(before.innerClientHeight + 40);
});

test("talk 批注：Cmd/Ctrl+Enter 只保存，不多插入换行", async ({ page }) => {
	await page.goto("/talk/?t=mock");
	await page.locator(".block").nth(1).locator("button.add").click();
	await expect(page.locator(HOST.talkNote)).toBeVisible();

	const box = (await measure(page, HOST.talkNote))!;
	// 实测基线是 62px，不是 CSS 里写的 84px：`.editor textarea`（0,1,1）一直盖过
	// `.note-input`（0,1,0），84px 从未生效。换引擎后保持同一个可见高度。
	expect(box.hostHeight).toBeCloseTo(62, 0);
	expect(box.innerClientHeight).toBeGreaterThan(56);

	await typeInto(page, HOST.talkNote, "第一行\n第二行");
	await page.keyboard.press("ControlOrMeta+Enter");

	await expect(page.locator(HOST.talkNote)).toHaveCount(0);
	await expect
		.poll(async () => (await requests(page, "/api/notes")).length)
		.toBeGreaterThan(0);
	const saved = await requests(page, "/api/notes");
	const last = saved.at(-1);
	const lastNotes = last ? (last.body as { notes: Record<string, string> }).notes : {};
	const note = Object.values(lastNotes)[0];
	expect(note).toBe("第一行\n第二行");
	expect(note.endsWith("\n")).toBe(false);
});

test("talk 底栏：静止一行、聚焦变高、失焦收回一行，且一次点击就发出", async ({ page }) => {
	await page.goto("/talk/?t=mock");
	const composer = page.locator(HOST.composer);
	await expect(composer).toBeVisible();

	const rest = (await measure(page, HOST.composer))!;
	// 约 35px：line-height + 上下 padding + border
	expect(rest.hostHeight).toBeGreaterThan(32);
	expect(rest.hostHeight).toBeLessThan(40);

	await typeInto(page, HOST.composer, "第一行\n第二行\n第三行\n第四行");
	const grown = (await measure(page, HOST.composer))!;
	expect(grown.hostHeight).toBeGreaterThan(rest.hostHeight + 30);
	// 高亮层同步长高，而不是只有宿主变大
	expect(grown.innerHeight).toBeGreaterThan(rest.innerHeight + 30);

	// 真实按下 → 失焦收缩 → 抬起：收缩必须等到 pointerup 之后，
	// 否则按钮会在按下与抬起之间上移，第一次点击落空。
	const button = page.locator("footer button.btn-approve");
	const box = (await button.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.up();
	// 自定义元素不是表单控件，toBeDisabled() 不适用；控件确实进了 disabled 态。
	await expect(page.locator(HOST.composer)).toHaveAttribute("disabled", "");
	await expect
		.poll(async () => (await requests(page, "/api/continue")).length)
		.toBe(1);
});

test("UAT 打回备注：72 起步、180 封顶、超出内部滚动、2000 字上限", async ({ page }) => {
	await page.goto("/uat/?t=mock");
	await page.locator(".item").first().locator("button.send-back").click();
	await expect(page.locator(HOST.uatNote)).toBeVisible();

	const start = (await measure(page, HOST.uatNote))!;
	expect(start.hostHeight).toBeCloseTo(72, 0);
	expect(start.innerClientHeight).toBeGreaterThan(66);
	const appearance = await presentation(page, HOST.uatNote);
	expect(appearance.color).toBe("rgb(117, 117, 117)");
	expect(appearance.opacity).toBe("1");

	const lines = Array.from({ length: 30 }, (_, i) => `第 ${i + 1} 行备注`).join("\n");
	await typeInto(page, HOST.uatNote, lines);
	const capped = (await measure(page, HOST.uatNote))!;
	expect(capped.hostHeight).toBeCloseTo(180, 0);
	// 封顶后由内部输入区滚动，而不是把内容裁掉
	expect(capped.innerScrollHeight).toBeGreaterThan(capped.innerClientHeight + 20);

	await typeInto(page, HOST.uatNote, "x".repeat(2100));
	const limited = (await measure(page, HOST.uatNote))!;
	expect(limited.valueLength).toBe(2000);
});

test("UAT 打回备注：收起时写入备注原文，组合输入未回写 signal 也不丢", async ({ page }) => {
	await page.goto("/uat/?t=mock");
	const row = page.locator(".item", { hasText: "Editor bridge" });
	await row.locator("button.send-back").click();
	await expect(page.locator(HOST.uatNote)).toBeVisible();
	await typeInto(page, HOST.uatNote, "旧");
	// 组合输入刚结束时 signal 可能晚一拍：只把元素值改成新文本，不发 pd-input。
	await page.evaluate((sel) => {
		const host = document.querySelector(sel) as HTMLElement & {
			editor?: { textarea: HTMLTextAreaElement };
		};
		const ta = host.editor!.textarea;
		ta.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		ta.value = "打回：按钮颜色不对";
		const event = new Event("input", { bubbles: true });
		Object.defineProperty(event, "isComposing", { value: true });
		ta.dispatchEvent(event);
		ta.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
	}, HOST.uatNote);

	// 收起备注是显式写入点：失焦不再自己写盘，但这一下必须带上元素里的原文。
	await row.locator("button.ghost.small").click();
	await expect
		.poll(async () =>
			(await requests(page, "/api/reject"))
				.map((entry) => (entry.body as { note?: string }).note)
				.includes("打回：按钮颜色不对"),
		)
		.toBe(true);
});

test("spec 批注：Enter 续列表、Tab/Shift+Tab 缩进、Esc 后 Tab 移焦", async ({ page }) => {
	await page.locator(".block").first().locator("button.add").click();
	await typeInto(page, HOST.specNote, "- 第一项");
	await page.keyboard.press("Enter");
	expect(await innerValue(page, HOST.specNote)).toBe("- 第一项\n- ");

	await page.keyboard.press("Tab");
	expect(await innerValue(page, HOST.specNote)).toBe("- 第一项\n  - ");
	await page.keyboard.press("Shift+Tab");
	expect(await innerValue(page, HOST.specNote)).toBe("- 第一项\n- ");

	await page.keyboard.press("Escape");
	await page.keyboard.press("Tab");
	expect(await innerValue(page, HOST.specNote)).toBe("- 第一项\n- ");
	const stillFocused = await page.evaluate((sel) => {
		const host = document.querySelector(sel) as HTMLElement & {
			shadowRoot: ShadowRoot;
			editor?: { textarea: HTMLTextAreaElement };
		};
		return host.shadowRoot.activeElement === host.editor?.textarea;
	}, HOST.specNote);
	expect(stillFocused).toBe(false);
});

test("spec 批注：组合输入尚未回写 signal 时，保存仍取最新文本", async ({ page }) => {
	await page.locator(".block").first().locator("button.add").click();
	await typeInto(page, HOST.specNote, "旧");
	await page.evaluate((sel) => {
		const host = document.querySelector(sel) as HTMLElement & {
			editor?: { textarea: HTMLTextAreaElement };
		};
		const ta = host.editor!.textarea;
		ta.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
		ta.value = "任务: 组合中的新文本";
		const event = new Event("input", { bubbles: true });
		Object.defineProperty(event, "isComposing", { value: true });
		ta.dispatchEvent(event);
		// compositionend 之后故意不再发 input：signal 仍是“旧”，元素值才是新文本。
		ta.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
	}, HOST.specNote);

	await page.locator(".editor-actions button.primary").click();
	const saved = await requests(page, "/api/annotate");
	const payload = saved[0].body as {
		annotations: { blocks: Array<{ annotations: Array<{ comment: string }> }> };
	};
	expect(payload.annotations.blocks[0]?.annotations[0]?.comment).toBe("任务: 组合中的新文本");
});

test("talk 底栏：长文封顶内滚、失焦收回，窄屏 reduced-motion 不改行为", async ({ page }) => {
	await page.setViewportSize({ width: 700, height: 900 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/talk/?t=mock");

	const lines = Array.from({ length: 30 }, (_, i) => `第 ${i + 1} 行`).join("\n");
	await typeInto(page, HOST.composer, lines);
	const capped = (await measure(page, HOST.composer))!;
	// 900px 视口的 40vh = 360，仍由 220px 常量封顶。
	expect(capped.hostHeight).toBeCloseTo(220, 0);
	expect(capped.innerScrollHeight).toBeGreaterThan(capped.innerClientHeight + 20);
	expect(await innerValue(page, HOST.composer)).toBe(lines);

	const chrome = await page.evaluate(() => ({
		transition: getComputedStyle(document.querySelector("pd-editor.composer-input")!).transitionDuration,
		outline: getComputedStyle(document.querySelector(".outline")!).display,
	}));
	expect(chrome.transition).toBe("0s");
	expect(chrome.outline).toBe("none");

	await page.locator(".masthead").click();
	await expect
		.poll(async () => (await measure(page, HOST.composer))?.hostHeight ?? 0)
		.toBeLessThan(40);
	// 收回只改变可视高度，草稿原文不丢。
	expect(await innerValue(page, HOST.composer)).toBe(lines);
});

test("UAT 打回：打字不写账本，Hide note 写草稿，行内 Send back 只交付这一条且页面不关", async ({ page }) => {
	await page.goto("/uat/?t=mock");
	const row = page.locator(".item", { hasText: "Editor bridge" });
	await row.locator("button.send-back").click();
	await expect(page.locator(HOST.uatNote)).toBeVisible();
	const writes = async () =>
		(await requests(page, "/api/reject")).map((entry) => entry.body as { item?: string; note?: string });
	// 打开编辑器写一条空备注；之后每一条写都必须来自一次显式点击。
	expect(await writes()).toEqual([{ item: "U-1", note: "" }]);

	await typeInto(page, HOST.uatNote, "需要修正保存时序");
	// 停多久都不写；没有防抖。
	await page.waitForTimeout(1_200);
	expect(await writes()).toEqual([{ item: "U-1", note: "" }]);

	await row.locator("button.ghost.small").click();
	await expect.poll(async () => (await writes()).length).toBe(2);
	expect((await writes()).at(-1)).toEqual({ item: "U-1", note: "需要修正保存时序" });

	// 草稿态：未交付、行内带 Send back；底部不再有批量 Continue。
	await expect(row).toContainText("draft saved");
	await expect(page.locator("footer button.continue")).toHaveCount(0);
	await expect(page.locator(".agent-status")).toContainText("Agent idle");
	await row.locator("button.send-back.small").click();
	await expect.poll(async () => (await requests(page, "/api/send")).length).toBe(1);
	expect((await requests(page, "/api/send"))[0].body).toEqual({
		item: "U-1",
		note: "需要修正保存时序",
	});
	await expect(row.locator(".badge.delivered")).toBeVisible();
	await expect(row).toContainText("delivered to agent");
	await expect(page.locator(HOST.uatNote)).toHaveCount(0);
	await expect(page.locator(".closed-overlay")).toHaveCount(0);
});

test("UAT 编辑器主 Send back 立即交付，页面保持打开，Agent 状态跟随刷新", async ({ page }) => {
	await page.goto("/uat/?t=mock");
	const row = page.locator(".item", { hasText: "Editor bridge" });
	await row.locator("button.send-back").click();
	await typeInto(page, HOST.uatNote, "只改这一条");
	await page.locator(".send-now").click();
	await expect.poll(async () => (await requests(page, "/api/send")).length).toBe(1);
	expect((await requests(page, "/api/send"))[0].body).toEqual({
		item: "U-1",
		note: "只改这一条",
	});
	await expect(row.locator(".badge.delivered")).toBeVisible();
	await expect(page.locator(HOST.uatNote)).toHaveCount(0);
	await expect(page.locator("footer button.continue")).toHaveCount(0);
	await expect(page.locator(".closed-overlay")).toHaveCount(0);

	await page.request.get("/__uat_busy?on=1");
	await page.getByRole("button", { name: "refresh" }).click();
	await expect(page.locator(".agent-status")).toContainText("Agent working");
});

test("UAT 打回发送失败：编辑器和备注保留，可以原样重试", async ({ page }) => {
	await page.goto("/uat/?t=mock");
	const row = page.locator(".item", { hasText: "Editor bridge" });
	await row.locator("button.send-back").click();
	await typeInto(page, HOST.uatNote, "失败后不能丢这段备注");
	await page.request.get("/__uat_fail_send?on=1");
	await page.locator(".send-now").click();

	await expect(page.locator(".banner.error")).toContainText("The agent could not be reached");
	await expect(page.locator(HOST.uatNote)).toBeVisible();
	expect(await innerValue(page, HOST.uatNote)).toBe("失败后不能丢这段备注");
	await expect(page.locator(".send-now")).toBeEnabled();
	await expect(row.locator(".badge.delivered")).toHaveCount(0);

	await page.request.get("/__uat_fail_send?on=0");
	await page.locator(".send-now").click();
	await expect(row.locator(".badge.delivered")).toBeVisible();
	await expect(page.locator(HOST.uatNote)).toHaveCount(0);
});

test("UAT 并行打回两条：各自保持 Sending，第一条不会被第二次发送重新启用", async ({ page }) => {
	await page.request.post("/api/reject", { data: { item: "U-1", note: "第一条备注" } });
	await page.request.post("/api/reject", { data: { item: "U-2", note: "第二条备注" } });
	await page.request.get("/__uat_send_delay?ms=300");
	await page.goto("/uat/?t=mock");
	const first = page.locator(".item", { hasText: "Editor bridge" }).locator("button.send-back.small");
	const second = page.locator(".item", { hasText: "Composer" }).locator("button.send-back.small");

	await first.click();
	await second.click();
	// 两个请求都在飞行：开始第二条不能把第一条的按钮重新启用，否则会重复派发。
	await expect(first).toBeDisabled();
	await expect(second).toBeDisabled();
	await expect.poll(async () => (await requests(page, "/api/send")).length).toBe(2);
	await expect(page.locator(".badge.delivered")).toHaveCount(2);
	expect((await requests(page, "/api/send")).map((entry) => entry.body)).toEqual([
		{ item: "U-1", note: "第一条备注" },
		{ item: "U-2", note: "第二条备注" },
	]);
});

test("UAT 打回备注：刷新列表不重建输入框，光标留在原处", async ({ page }) => {
	await page.goto("/uat/?t=mock");
	await page.locator(".item").first().locator("button.send-back").click();
	await expect(page.locator(HOST.uatNote)).toBeVisible();
	await typeInto(page, HOST.uatNote, "0123456789");
	// 光标放回中间，然后把整行交给一次真实的 state 重装（页头 refresh）。
	await page.evaluate((sel) => {
		const host = document.querySelector(sel) as HTMLElement & {
			editor?: { textarea: HTMLTextAreaElement };
		};
		const ta = host.editor!.textarea;
		(window as unknown as { __ta: HTMLTextAreaElement }).__ta = ta;
		ta.setSelectionRange(5, 5);
	}, HOST.uatNote);

	await page.getByRole("button", { name: "refresh" }).click();
	await expect.poll(async () => (await requests(page, "/api/state")).length).toBeGreaterThan(1);

	const after = await page.evaluate((sel) => {
		const host = document.querySelector(sel) as HTMLElement & {
			editor?: { textarea: HTMLTextAreaElement };
		};
		const ta = host.editor!.textarea;
		return {
			sameNode: ta === (window as unknown as { __ta: HTMLTextAreaElement }).__ta,
			caret: ta.selectionStart,
			value: ta.value,
		};
	}, HOST.uatNote);
	// <For> 按对象引用比，每次快照都是新对象。编辑中的项必须被钉住，
	// 否则换掉的是元素本身：光标跳到末尾（实测 5 → 62），输入法组合也会丢。
	expect(after.sameNode).toBe(true);
	expect(after.caret).toBe(5);
	expect(after.value).toBe("0123456789");
});
