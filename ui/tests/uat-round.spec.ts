import { expect, test } from "@playwright/test";

/**
 * The `Shipped this round` tab after the two-level change.
 *
 * A row is one module's outcome; its highlights live behind a disclosure so the
 * screenshot stays short. The contract these cases pin: a row with details is a
 * keyboard-reachable button, closing it removes the detail text from the DOM,
 * and a legacy row without details keeps the flat layout with no affordance.
 */

test.beforeEach(async ({ page }) => {
	await page.goto("/uat/?t=mock");
	await page.getByRole("tab", { name: "Shipped this round" }).click();
});

test("a module row opens and closes its highlights", async ({ page }) => {
	const head = page.getByRole("button", { name: /payment module now handles refunds/ });
	await expect(head).toHaveAttribute("aria-expanded", "false");
	await expect(page.getByText("Refunds can be issued from the order page.")).toHaveCount(0);

	await head.click();
	await expect(head).toHaveAttribute("aria-expanded", "true");
	await expect(page.getByText("Refunds can be issued from the order page.")).toBeVisible();
	await expect(page.getByText("A refund no longer blocks the month close.")).toBeVisible();

	await head.click();
	await expect(head).toHaveAttribute("aria-expanded", "false");
	await expect(page.getByText("Refunds can be issued from the order page.")).toHaveCount(0);
});

test("the same disclosure works from the keyboard", async ({ page }) => {
	const head = page.getByRole("button", { name: /payment module now handles refunds/ });
	await head.focus();
	await page.keyboard.press("Enter");
	await expect(head).toHaveAttribute("aria-expanded", "true");
	await expect(page.getByText("Refunds can be issued from the order page.")).toBeVisible();
});

test("a row without details stays flat and has no disclosure", async ({ page }) => {
	await expect(page.getByText("Credentials stay behind a prompt in every mode.")).toBeVisible();
	await expect(page.getByRole("button", { name: /Credentials stay behind a prompt/ })).toHaveCount(0);
});

test("the sheet counts areas and details separately", async ({ page }) => {
	await expect(page.locator(".round-count")).toHaveText("2 areas · 2 details");
});

test("identical row sentences still toggle independently", async ({ page }) => {
	await page.goto("/uat/?t=mock&case=duplicate-round");
	await page.getByRole("tab", { name: "Shipped this round" }).click();
	const rows = page.getByRole("button", { name: /payment module now handles refunds/ });
	await expect(rows).toHaveCount(2);

	await rows.nth(0).click();
	await expect(rows.nth(0)).toHaveAttribute("aria-expanded", "true");
	await expect(rows.nth(1)).toHaveAttribute("aria-expanded", "false");
	await expect(
		page.getByText("The second row with the same sentence stays independent."),
	).toHaveCount(0);
});

test("a details toggle without area or record metadata stays right-aligned", async ({ page }) => {
	await page.goto("/uat/?t=mock&case=duplicate-round");
	await page.getByRole("tab", { name: "Shipped this round" }).click();
	const row = page
		.getByRole("button", { name: /payment module now handles refunds/ })
		.nth(1);
	await expect(row.locator(".round-tag")).toHaveCount(0);
	const offsets = await row.evaluate((button) => {
		const meta = button.querySelector(".round-meta")?.getBoundingClientRect();
		const toggle = button.querySelector(".round-toggle")?.getBoundingClientRect();
		return meta && toggle ? { metaRight: meta.right, toggleRight: toggle.right } : undefined;
	});
	expect(offsets).toBeDefined();
	expect(Math.abs(offsets!.metaRight - offsets!.toggleRight)).toBeLessThan(1);
});
