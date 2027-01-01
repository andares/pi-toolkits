import { expect, test } from "@playwright/test";

/**
 * The `Changelog` tab: the third view on the acceptance page.
 *
 * These cases pin the contract the server relies on: only unexcluded entries
 * are posted, the write names the selected target, written entries drop off
 * the draft, and an excluded row is visibly struck through.
 */

test.beforeEach(async ({ request }) => {
	await request.post("/__reset");
});

test("the Changelog tab sits right of Shipped this round and shows existing and draft entries", async ({
	page,
}) => {
	await page.goto("/uat/?t=mock");
	await expect(page.getByRole("tab")).toHaveText([
		"Checklist",
		"Shipped this round",
		"Changelog",
	]);

	await page.getByRole("tab", { name: "Changelog" }).click();
	await expect(page.getByText("Existing unreleased note.")).toBeVisible();
	await expect(page.getByText("Old release note.")).toBeVisible();
	await expect(page.getByText("新增 Changelog 页签。")).toBeVisible();
	await expect(page.getByText("Adds a Changelog tab.")).toBeVisible();
});

test("the page language switch localizes the Changelog chrome but not the bilingual entries", async ({
	page,
}) => {
	await page.goto("/uat/?t=mock");
	await page.getByRole("button", { name: "中文" }).click();
	await page.getByRole("tab", { name: "变更日志" }).click();

	await expect(page.locator(".changelog-existing .kicker")).toHaveText("现有 CHANGELOG");
	await expect(page.locator(".changelog-draft .kicker")).toHaveText("下次发布的草稿");
	await expect(page.locator(".changelog-target")).toContainText("写入到");
	await expect(page.getByRole("button", { name: "更新 changelog" })).toBeVisible();
	await expect(page.getByText("新增 Changelog 页签。")).toBeVisible();
	await expect(page.getByText("Adds a Changelog tab.")).toBeVisible();
});

test("the existing changelog preview collapses and expands", async ({ page }) => {
	await page.goto("/uat/?t=mock");
	await page.getByRole("tab", { name: "Changelog" }).click();
	await expect(page.getByText("Existing unreleased note.")).toBeVisible();

	await page.getByRole("button", { name: "hide existing" }).click();
	await expect(page.getByText("Existing unreleased note.")).toHaveCount(0);

	await page.getByRole("button", { name: /show existing/ }).click();
	await expect(page.getByText("Existing unreleased note.")).toBeVisible();
});

test("excluding an entry strikes it through and leaves it out of the write", async ({
	page,
	request,
}) => {
	await page.goto("/uat/?t=mock");
	await page.getByRole("tab", { name: "Changelog" }).click();

	const firstRow = page.locator(".changelog-row").first();
	const toggle = firstRow.getByRole("checkbox");
	await expect(toggle).toHaveAttribute("aria-checked", "true");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-checked", "false");
	await expect(firstRow).toHaveClass(/excluded/);
	const decoration = await firstRow
		.locator(".changelog-zh")
		.evaluate((el) => getComputedStyle(el).textDecorationLine);
	expect(decoration).toContain("line-through");

	await page.getByRole("button", { name: "Update changelog" }).click();
	await expect(page.locator(".changelog-row")).toHaveCount(1);
	// The written entry is gone; the excluded one stays for another target.
	await expect(page.getByText("更新模型按钮。")).toHaveCount(0);
	await expect(page.locator(".changelog-row").first()).toContainText("新增 Changelog 页签。");

	const log = (await (await request.get("/__requests")).json()) as Array<{
		path: string;
		body?: { target?: string; version?: string; entries?: Array<{ zh: string }> };
	}>;
	const write = log.find((entry) => entry.path === "/api/changelog/write");
	expect(write?.body?.target).toBe("unreleased");
	expect(write?.body?.entries?.map((entry) => entry.zh)).toEqual(["更新模型按钮。"]);
});

test("the target select lists Unreleased and every version section", async ({ page, request }) => {
	await page.goto("/uat/?t=mock");
	await page.getByRole("tab", { name: "Changelog" }).click();

	const select = page.locator(".changelog-target select");
	await expect(select.locator("option")).toHaveText(["Unreleased", "1.10.0 — 2026-12-31"]);
	await select.selectOption("1.10.0");
	await page.getByRole("button", { name: "Update changelog" }).click();
	await expect(page.locator(".changelog-row")).toHaveCount(0);

	const log = (await (await request.get("/__requests")).json()) as Array<{
		path: string;
		body?: { target?: string; version?: string };
	}>;
	const write = log.find((entry) => entry.path === "/api/changelog/write");
	expect(write?.body?.target).toBe("version");
	expect(write?.body?.version).toBe("1.10.0");
});

test("Update is disabled when every entry is excluded", async ({ page }) => {
	await page.goto("/uat/?t=mock");
	await page.getByRole("tab", { name: "Changelog" }).click();
	const toggles = page.locator(".changelog-toggle");
	await toggles.nth(0).click();
	await toggles.nth(1).click();
	await expect(page.getByRole("button", { name: "Update changelog" })).toBeDisabled();
	await expect(page.locator(".changelog-draft .round-count")).toContainText("0 selected");
});

test("opening the tab with no draft yet drafts once", async ({ page, request }) => {
	await page.goto("/uat/?t=mock&case=changelog-fresh");
	await page.getByRole("tab", { name: "Changelog" }).click();

	await expect
		.poll(async () => {
			const log = (await (await request.get("/__requests")).json()) as Array<{ path: string }>;
			return log.filter((entry) => entry.path === "/api/changelog/generate").length;
		})
		.toBe(1);

	await page.getByRole("tab", { name: "Checklist" }).click();
	await page.getByRole("tab", { name: "Changelog" }).click();
	const log = (await (await request.get("/__requests")).json()) as Array<{ path: string }>;
	expect(log.filter((entry) => entry.path === "/api/changelog/generate")).toHaveLength(1);
});
