import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

/**
 * Browser regression for the footer model picker shared by ask-talk and ask-spec.
 *
 * jsdom cannot measure scroll containers or masks, so the parts that matter here
 * (fixed 340px all-models list, elastic favorites capped at 6 rows with its own
 * scroll, bottom-anchored popover, trailing fade mask instead of an ellipsis,
 * placement and disabled states) run in a real Chromium against mock profiles.
 */

let mock: ChildProcess | undefined;
let origin = "";

async function freePort(): Promise<number> {
	const socket = createServer();
	await new Promise<void>((resolve) => socket.listen(0, "127.0.0.1", resolve));
	const address = socket.address();
	if (address === null || typeof address === "string") throw new Error("no mock port");
	const { port } = address;
	await new Promise<void>((resolve) => socket.close(() => resolve()));
	return port;
}

test.beforeAll(async () => {
	const port = await freePort();
	origin = `http://127.0.0.1:${port}`;
	mock = spawn(process.execPath, [fileURLToPath(new URL("./mock-server.mjs", import.meta.url)), String(port)], {
		stdio: "ignore",
	});
	for (let attempt = 0; attempt < 100; attempt += 1) {
		try {
			if ((await fetch(`${origin}/__reset`)).ok) return;
		} catch {
			// Not listening yet.
		}
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
	throw new Error("model picker mock server did not start");
});

test.afterAll(async () => {
	if (!mock) return;
	await new Promise<void>((resolve) => {
		mock!.once("exit", () => resolve());
		mock!.kill();
	});
});

test.beforeEach(async ({ page }) => {
	await page.request.get(`${origin}/__reset`);
});

async function openPage(page: Page, mode: "talk" | "spec", query = ""): Promise<void> {
	await page.goto(`${origin}/${mode}/${query ? `?case=${query}` : ""}`);
	await expect(page.locator("footer .model-trigger")).toBeVisible();
}

async function geometry(page: Page) {
	return page.evaluate(() => {
		const rect = (selector: string) => {
			const el = document.querySelector(selector);
			if (!el) return null;
			const r = el.getBoundingClientRect();
			return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
		};
		const list = document.querySelector(".model-list");
		const favList = document.querySelector(".model-favorites-list");
		return {
			trigger: rect("footer .model-trigger"),
			popover: rect(".model-popover"),
			list: list ? { ...rect(".model-list")!, clientHeight: list.clientHeight } : null,
			favorites: rect(".model-favorites"),
			favHead: rect(".model-favorites-head"),
			favList: favList
				? { ...rect(".model-favorites-list")!, clientHeight: favList.clientHeight, scrollHeight: favList.scrollHeight }
				: null,
		};
	});
}

test("talk footer: trigger sits left of Continue and popover opens above it", async ({ page }) => {
	await openPage(page, "talk");
	const trigger = page.locator("footer .model-trigger");
	await expect(trigger).toContainText("deepseek-v4.1-flash");

	const before = await page.evaluate(() => {
		const actions = document.querySelector("footer.footer-talk .footer-actions")!;
		const kids = [...actions.children].map((el) => el.className);
		const btn = document.querySelector("footer .model-trigger")!.getBoundingClientRect();
		const cont = document.querySelector("footer .btn-approve")!.getBoundingClientRect();
		return { kids, triggerRight: btn.right, continueLeft: cont.left, triggerW: btn.width, triggerH: btn.height };
	});
	expect(before.kids[0]).toContain("model-picker");
	expect(before.kids[1]).toContain("btn-approve");
	expect(before.triggerW).toBe(196);
	expect(before.triggerH).toBe(44);
	expect(before.triggerRight).toBeLessThan(before.continueLeft);

	await trigger.click();
	await expect(page.locator(".model-popover")).toBeVisible();
	const g = await geometry(page);
	expect(g.popover!.width).toBe(360);
	expect(g.popover!.bottom).toBeLessThanOrEqual(g.trigger!.top - 8);
	expect(g.list!.height).toBe(340);

	// Favorites are excluded from the all-models list above.
	const favNames = await page.locator(".model-favorites-list .model-row-name").allTextContents();
	const modelNames = await page.locator(".model-list .model-row-name").allTextContents();
	expect(favNames.length).toBe(3);
	for (const name of favNames) expect(modelNames).not.toContain(name);
});

test("favorites grow up to 6 rows without touching the fixed list, then scroll on their own", async ({ page }) => {
	// 0 favorites: no favorites block at all.
	await openPage(page, "talk", "mp-none");
	await page.locator("footer .model-trigger").click();
	let g = await geometry(page);
	expect(g.favorites).toBeNull();
	expect(g.list!.height).toBe(340);
	const zeroBottom = g.popover!.bottom;

	// 3 favorites: elastic height = 25 + 3*32 + 8 = 129 content (+ 1px top divider).
	await openPage(page, "talk", "default");
	await page.locator("footer .model-trigger").click();
	g = await geometry(page);
	expect(g.favHead!.height).toBe(25);
	expect(g.favList!.height).toBe(104);
	expect(g.favorites!.height).toBe(130);
	expect(g.list!.height).toBe(340);

	// Exactly 6 favorites: 25 + 6*32 + 8 = 225 content, no internal scrolling yet.
	await openPage(page, "talk", "mp-six");
	await page.locator("footer .model-trigger").click();
	g = await geometry(page);
	expect(g.favList!.height).toBe(200);
	expect(g.favorites!.height).toBe(226);
	expect(g.favList!.scrollHeight).toBeLessThanOrEqual(g.favList!.clientHeight + 1);
	expect(g.list!.height).toBe(340);

	// 9 favorites: capped at 6 visible rows, favorites scroll internally, list stays 340,
	// and the popover bottom stays anchored to the trigger (grows upward, not downward).
	await openPage(page, "talk", "mp-many");
	await page.locator("footer .model-trigger").click();
	g = await geometry(page);
	expect(g.favorites!.height).toBe(226);
	expect(g.favList!.clientHeight).toBe(200);
	expect(g.favList!.scrollHeight).toBeGreaterThan(g.favList!.clientHeight);
	expect(g.list!.height).toBe(340);
	expect(Math.abs(g.popover!.bottom - zeroBottom)).toBeLessThan(1);

	// Scrolling favorites moves its rows but not its sticky heading or the list above.
	const headBefore = g.favHead!.top;
	await page.locator(".model-favorites-list").evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	const afterScroll = await geometry(page);
	expect(afterScroll.favHead!.top).toBe(headBefore);
	expect(afterScroll.list!.height).toBe(340);

	// All-models list scrolls independently too.
	await page.locator(".model-list").evaluate((el) => {
		el.scrollTop = 120;
	});
	expect(await page.locator(".model-list").evaluate((el) => el.scrollTop)).toBe(120);
});

test("empty states: only favorites when everything is favorited; no button when nothing exists", async ({ page }) => {
	await page.goto(`${origin}/talk/?case=mp-allfav`);
	await expect(page.locator("footer .model-trigger")).toBeVisible();
	await page.locator("footer .model-trigger").click();
	await expect(page.locator(".model-list")).toHaveCount(0);
	await expect(page.locator(".model-favorites")).toBeVisible();

	await page.goto(`${origin}/talk/?case=mp-empty`);
	await expect(page.locator("footer .btn-approve")).toBeVisible();
	await expect(page.locator("footer .model-picker")).toHaveCount(0);
});

test("long model names fade out with a mask instead of an ellipsis and keep chevron position", async ({ page }) => {
	await openPage(page, "talk", "mp-long");
	const info = await page.evaluate(() => {
		const wrap = document.querySelector(".model-trigger-name") as HTMLElement;
		const text = document.querySelector(".model-trigger-text") as HTMLElement;
		const chev = document.querySelector(".model-trigger-chevron") as HTMLElement;
		const btn = document.querySelector(".model-trigger") as HTMLElement;
		const style = getComputedStyle(wrap);
		return {
			text: text.textContent,
			textOverflow: getComputedStyle(text).textOverflow,
			mask: style.maskImage || style.webkitMaskImage,
			wrapWidth: wrap.getBoundingClientRect().width,
			chevRightGap: btn.getBoundingClientRect().right - chev.getBoundingClientRect().right,
			textWidth: text.scrollWidth,
		};
	});
	expect(info.text).toBe("kimi-for-coding-highspeed");
	expect(info.text).not.toContain("…");
	expect(info.textOverflow).toBe("clip");
	expect(info.textWidth).toBeGreaterThan(98);
	expect(info.wrapWidth).toBe(126);
	expect(info.mask).toContain("linear-gradient");
	// Chevron sits inside the 12px right padding, outside the 1px border.
	expect(Math.round(info.chevRightGap)).toBe(13);
});

test("picking a model posts /api/model and closes without sending Continue; Esc and outside close it", async ({ page }) => {
	await openPage(page, "talk");
	await page.locator("footer .model-trigger").click();
	await page.locator(".model-list .model-row", { hasText: "k3-256k" }).click();
	await expect(page.locator(".model-popover")).toHaveCount(0);
	await expect(page.locator("footer .model-trigger")).toContainText("k3-256k");

	const sent = await page.evaluate(async () => (await (await fetch("/__requests")).json()) as Array<{ path: string; body: unknown }>);
	expect(sent.filter((r) => r.path === "/api/model").map((r) => r.body)).toEqual([{ key: "kimi-coding/k3-256k" }]);
	expect(sent.some((r) => r.path === "/api/continue")).toBe(false);

	// Reopen: the picked row is marked selected; Escape closes.
	await page.locator("footer .model-trigger").click();
	await expect(page.locator(".model-list .model-row.is-selected .model-row-name")).toHaveText("k3-256k");
	await page.keyboard.press("Escape");
	await expect(page.locator(".model-popover")).toHaveCount(0);

	// Outside click closes.
	await page.locator("footer .model-trigger").click();
	await expect(page.locator(".model-popover")).toBeVisible();
	await page.locator("h1").click();
	await expect(page.locator(".model-popover")).toHaveCount(0);
});

test("spec footer: trigger sits before Send feedback and Approve spec and disables with the page", async ({ page }) => {
	await openPage(page, "spec");
	const order = await page.evaluate(() => {
		const actions = document.querySelector("footer .footer-actions")!;
		return [...actions.children].map((el) => el.className);
	});
	expect(order[0]).toContain("model-picker");
	expect(order[1]).toContain("btn-feedback");
	expect(order[2]).toContain("btn-approve");

	await page.locator("footer .model-trigger").click();
	await page.locator(".model-favorites-list .model-row", { hasText: "deepseek-flash" }).first().click();
	await expect(page.locator("footer .model-trigger")).toContainText("deepseek-flash");
	const sent = await page.evaluate(async () => (await (await fetch("/__requests")).json()) as Array<{ path: string }>);
	expect(sent.some((r) => r.path === "/api/decide")).toBe(false);

	// Disabled when decided (outcome set).
	await page.route("**/api/state**", async (route) => {
		const response = await route.fetch();
		const json = (await response.json()) as Record<string, unknown>;
		await route.fulfill({ json: { ...json, decided: true, decision: { action: "approve", at: "2026-12-08T10:00:00Z" } } });
	});
	await page.goto(`${origin}/spec/`);
	await expect(page.locator("footer .model-trigger")).toBeDisabled();
	await page.unroute("**/api/state**");

	// Disabled when viewing an older revision (readOnly).
	await page.route("**/api/state**", async (route) => {
		const response = await route.fetch();
		const json = (await response.json()) as Record<string, unknown>;
		await route.fulfill({
			json: {
				...json,
				version: 1,
				totalVersions: 2,
				history: [
					{ n: 2, at: "2026-12-08T10:00:00Z", changed: 1 },
					{ n: 1, at: "2026-12-08T09:00:00Z", changed: 1 },
				],
			},
		});
	});
	await page.goto(`${origin}/spec/`);
	await expect(page.locator("footer .model-trigger")).toBeDisabled();
});

test("talk Continue waits for the selection POST, including the composer shortcut", async ({ page }) => {
	let started = false;
	let release: () => void = () => undefined;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/api/model", async (route) => {
		started = true;
		await gate;
		await route.continue();
	});
	await openPage(page, "talk");
	await page.locator("footer .model-trigger").click();
	await page.locator(".model-list .model-row", { hasText: "k3-256k" }).click();
	await expect.poll(() => started).toBe(true);
	const continueButton = page.locator("footer .btn-approve");
	await expect(continueButton).toBeDisabled();

	// The button's disabled state alone is not enough: the composer's Cmd/Ctrl+Enter
	// path must observe the same in-flight selection guard.
	await page.locator("pd-editor.composer-input").click();
	await page.keyboard.insertText("queued while selecting");
	await page.keyboard.press("Control+Enter");
	let sent = await page.evaluate(async () => (await (await fetch("/__requests")).json()) as Array<{ path: string }>);
	expect(sent.some((entry) => entry.path === "/api/continue")).toBe(false);

	release();
	await expect(continueButton).toBeEnabled();
	await continueButton.click();
	await expect.poll(async () => {
		sent = await page.evaluate(async () => (await (await fetch("/__requests")).json()) as Array<{ path: string }>);
		return sent.some((entry) => entry.path === "/api/continue");
	}).toBe(true);
});

test("spec decisions wait for the selection POST", async ({ page }) => {
	let release: () => void = () => undefined;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/api/model", async (route) => {
		await gate;
		await route.continue();
	});
	await openPage(page, "spec");
	await page.locator("footer .model-trigger").click();
	await page.locator(".model-list .model-row", { hasText: "k3-256k" }).click();
	await expect(page.locator("footer .btn-feedback")).toBeDisabled();
	await expect(page.locator("footer .btn-approve")).toBeDisabled();
	release();
	await expect(page.locator("footer .btn-feedback")).toBeEnabled();
	await page.locator("footer .btn-feedback").click();
	await expect.poll(async () => {
		const sent = await page.evaluate(async () => (await (await fetch("/__requests")).json()) as Array<{ path: string }>);
		return sent.some((entry) => entry.path === "/api/decide");
	}).toBe(true);
});

test("talk footer: trigger disables once the snapshot is sent", async ({ page }) => {
	await page.route("**/api/state**", async (route) => {
		const response = await route.fetch();
		const json = (await response.json()) as Record<string, unknown>;
		await route.fulfill({ json: { ...json, sent: true } });
	});
	await page.goto(`${origin}/talk/`);
	await expect(page.locator("footer .model-trigger")).toBeDisabled();
});
