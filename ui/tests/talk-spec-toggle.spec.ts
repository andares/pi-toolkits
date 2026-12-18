import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

/**
 * The talk footer's "Spec mode" switch.
 *
 * The footer is one 76px row; the switch has to sit inline to the left of the
 * composer without wrapping or pushing the input out of the card. These cases
 * pin that geometry and the two protocol fields (saved switch + Continue flag).
 */

interface Rect {
	x: number;
	y: number;
	left: number;
	width: number;
	height: number;
	right: number;
	bottom: number;
}

async function layout(page: Page): Promise<{
	toggle: Rect;
	composer: Rect;
	notes: Rect;
	footer: Rect;
}> {
	return page.evaluate(() => {
		const box = (selector: string) => {
			const rect = document.querySelector(selector)!.getBoundingClientRect();
			return {
				x: rect.x,
				y: rect.y,
				left: rect.left,
				width: rect.width,
				height: rect.height,
				right: rect.right,
				bottom: rect.bottom,
			};
		};
		return {
			toggle: box("footer .spec-toggle"),
			composer: box("footer .composer-input"),
			notes: box("footer .notes-count"),
			footer: box("footer.footer-talk"),
		};
	});
}

async function requests(page: Page, path: string) {
	const all = await page.evaluate(
		async () => (await (await fetch("/__requests")).json()) as Array<{ path: string; body: unknown }>,
	);
	return all.filter((entry) => entry.path === path);
}

async function typeComposer(page: Page, text: string): Promise<void> {
	await page.evaluate(() => {
		const host = document.querySelector("pd-editor.composer-input") as
			| (HTMLElement & { editor?: { focus(): void } })
			| null;
		host?.editor?.focus();
	});
	await page.keyboard.insertText(text);
}

/**
 * This file gets its own mock process. The shared server's `/__reset` clears a
 * global request log, so resetting it here can erase a concurrently running
 * editor test's requests and turn a green suite into a timing-dependent one.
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
			// The listener is not ready yet.
		}
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
	throw new Error("talk toggle mock server did not start");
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
	await page.goto(`${origin}/talk/?t=mock`);
});

test("the switch sits inline left of the composer and keeps the footer one row", async ({ page }) => {
	const toggle = page.locator("footer button.spec-toggle");
	await expect(toggle).toBeVisible();
	await expect(toggle).toHaveAttribute("role", "switch");
	await expect(toggle).toHaveAttribute("aria-checked", "false");
	await expect(toggle).toContainText("Spec mode");

	const box = await layout(page);
	// Order: note pill → switch → composer, with the switch vertically centred on the input.
	expect(box.toggle.left).toBeGreaterThan(box.notes.right);
	expect(box.toggle.right).toBeLessThanOrEqual(box.composer.x);
	const toggleMid = (box.toggle.y + box.toggle.bottom) / 2;
	const composerMid = (box.composer.y + box.composer.bottom) / 2;
	expect(Math.abs(toggleMid - composerMid)).toBeLessThanOrEqual(2);
	expect(box.toggle.height).toBeCloseTo(35, 0);
	expect(box.footer.height).toBeCloseTo(76, 0);
	// The switch is fully inside the footer bar, not hanging off its edge.
	expect(box.toggle.x).toBeGreaterThan(box.footer.x);
	expect(box.toggle.right).toBeLessThan(box.footer.right);

	// Narrow screens stack the footer but keep the switch on the composer row.
	await page.setViewportSize({ width: 700, height: 900 });
	const narrow = await layout(page);
	expect(narrow.toggle.right).toBeLessThanOrEqual(narrow.composer.x);
	expect(Math.abs((narrow.toggle.y + narrow.toggle.bottom) / 2 - (narrow.composer.y + narrow.composer.bottom) / 2)).toBeLessThanOrEqual(2);
	expect(narrow.toggle.right).toBeLessThanOrEqual(700);
});

test("the switch toggles by click and keyboard and is saved with the draft", async ({ page }) => {
	const toggle = page.locator("footer button.spec-toggle");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-checked", "true");
	await expect
		.poll(async () =>
			(await requests(page, "/api/notes")).some(
				(entry) => (entry.body as { specMode?: boolean } | undefined)?.specMode === true,
			),
		)
		.toBe(true);

	await toggle.focus();
	await page.keyboard.press("Space");
	await expect(toggle).toHaveAttribute("aria-checked", "false");
	await page.keyboard.press("Enter");
	await expect(toggle).toHaveAttribute("aria-checked", "true");
});

test("the saved switch survives an actual page refresh", async ({ page }) => {
	const toggle = page.locator("footer button.spec-toggle");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-checked", "true");
	await expect
		.poll(async () =>
			(await requests(page, "/api/notes")).some(
				(entry) => (entry.body as { specMode?: boolean } | undefined)?.specMode === true,
			),
		)
		.toBe(true);

	await page.reload();
	await expect(page.locator("footer button.spec-toggle")).toHaveAttribute("aria-checked", "true");
});

test("Continue sends the switch state with the message", async ({ page }) => {
	const toggle = page.locator("footer button.spec-toggle");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-checked", "true");
	await typeComposer(page, "shape this into a spec");

	await page.locator("footer button.btn-approve").click();
	await expect.poll(async () => (await requests(page, "/api/continue")).length).toBe(1);
	const body = (await requests(page, "/api/continue"))[0]?.body as {
		message: string;
		specMode: boolean;
	};
	expect(body.message).toBe("shape this into a spec");
	expect(body.specMode).toBe(true);
});

test("Continue sends specMode false when the switch was left off", async ({ page }) => {
	const toggle = page.locator("footer button.spec-toggle");
	await expect(toggle).toHaveAttribute("aria-checked", "false");
	await typeComposer(page, "plain reply");

	await page.locator("footer button.btn-approve").click();
	await expect.poll(async () => (await requests(page, "/api/continue")).length).toBe(1);
	const body = (await requests(page, "/api/continue"))[0]?.body as { specMode: boolean };
	expect(body.specMode).toBe(false);
});
