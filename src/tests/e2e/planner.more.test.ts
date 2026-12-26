/**
 * The planner's More tab on a phone, which leads to the rest of the office: its sections, the settings
 * for who manages the organization, and the scanner. The mobile app has these same pages
 * (docs/agents/mobile.md).
 */
import { expect, test } from "vite-plus/test";

import { mobileViewport, organizations, useApp, users, value } from "#e2e/app.ts";

const app = useApp({ viewport: mobileViewport });
const { north } = organizations;

const more = () => app.page.locator("main");

test("an owner reaches the office's sections and the settings", async () => {
	const { page } = app;
	await app.go("/planner");
	await page.locator('[data-tab="more"]').click();
	await page.getByRole("heading", { name: "More", level: 1 }).waitFor();
	const hrefs = await more()
		.locator("a[data-more-page]")
		.evaluateAll((links) =>
			links.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
		);
	expect(hrefs).toEqual(
		expect.arrayContaining(["/", "/orders", "/equipment", "/engineers", "/invoices", "/settings"]),
	);

	await more().getByRole("link", { name: "Organization settings" }).click();
	await page.getByRole("heading", { name: "Organization settings", level: 1 }).waitFor();
	expect(app.path()).toBe("/settings");
});

test("a planner who doesn't manage the organization isn't led to the settings", async () => {
	await app.signIn(users.planner);
	await app.go("/planner/more");
	await more().getByRole("link", { name: "Equipment" }).waitFor();
	expect(await more().getByRole("link", { name: "Organization settings" }).count()).toBe(0);
});

test("a serial number typed in the scanner opens the unit in the office", async () => {
	const { page } = app;
	const serial = await value<string>(
		"select serial_number from equipment where organization_id = ? order by id limit 1",
		[north.id],
	);
	await app.go("/planner/more");
	await more().getByRole("link", { name: "Scan a QR code" }).click();
	await page.getByLabel("Serial number or code").fill(serial);
	await page.getByRole("button", { name: "Open", exact: true }).click();
	await expect.poll(() => app.path()).toBe(`/equipment/${serial}`);
});

test("an order's page for a phone leads to all of it", async () => {
	const { page } = app;
	const number = await value<string>(
		`select number from "order" where organization_id = ? order by id limit 1`,
		[north.id],
	);
	await app.go(`/planner/${number}`);
	await page.getByRole("link", { name: "Everything about this order" }).click();
	await expect.poll(() => app.path()).toBe(`/orders/${number}`);
});

test("in the app, the office's search is at the top, clear of the keyboard", async () => {
	const { page } = app;
	await app.go("/orders");
	// As the mobile app's hooks do.
	await page.evaluate(() => (document.body.dataset.touch = ""));
	await page.locator("header button[aria-keyshortcuts]").click();
	const box = await page.locator("[data-command-dialog]").boundingBox();
	expect(box!.y).toBeLessThan(40);
	expect(box!.y + box!.height).toBeLessThan(mobileViewport.height * 0.65);
});
