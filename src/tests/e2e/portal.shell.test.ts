/**
 * What the three phone portals (the customer's, the engineer's and the planner's) have in common, on
 * a phone: each page's app bar with the page's one heading, the way back from a record, one place for
 * notifications, a page that prints without the bars, and one feed of changes, their own, which stays
 * open from tab to tab. What each portal shows is in its own files.
 */
import type { Request } from "playwright";
import { beforeAll, describe, expect, test } from "vite-plus/test";

import { mobileViewport, quiet, useApp, users } from "./app.ts";

const app = useApp({ user: users.engineer, viewport: mobileViewport });

const portals = [
	{
		role: "customer",
		user: users.riedel,
		home: "/portal",
		list: "/portal/equipment",
		record: "main [data-unit]",
		feed: "watchPortalChanges",
	},
	{
		role: "engineer",
		user: users.engineer,
		home: "/my",
		list: "/my",
		record: "main a[data-order]",
		feed: "watchFieldChanges",
	},
	{
		role: "planner",
		user: users.planner,
		home: "/planner",
		list: "/planner/customers",
		record: 'main a[href*="/planner/customers/"]',
		feed: "watchTenantChanges",
	},
];

const bar = () => app.page.locator("[data-app-bar]");
const tabs = () => app.page.locator("[data-tab-bar]");

/** The page has one app bar, at the top, whose title is the page's only `<h1>`. */
async function expectOneHeading() {
	const { page } = app;
	await expect.poll(() => bar().locator("h1").count()).toBe(1);
	expect(await page.locator("h1").count()).toBe(1);
	expect((await bar().locator("h1").innerText()).trim(), app.path()).not.toBe("");
	expect((await bar().boundingBox())!.y, app.path()).toBe(0);
}

describe.each(portals)("the $role portal", ({ user, home, list, record, feed }) => {
	beforeAll(async () => {
		await app.signIn(user);
	});

	test("keeps one heading, one toaster and its own feed from tab to tab", async () => {
		const { page } = app;
		const feeds: string[] = [];
		let shellStreams = 0;
		const asked = (request: Request) => {
			const name = new URL(request.url()).pathname.split("/").at(-1)!;
			if (/^watch(?:Portal|Field|Tenant)Changes$/.test(name)) feeds.push(name);
			if (name === "watchShell") shellStreams++;
		};
		page.on("request", asked);
		try {
			await app.go(home);
			await expect.poll(() => feeds).toEqual([feed]);
			// The scanner covers the tabs: it's tested apart.
			const ids = await tabs()
				.locator('a:not([data-tab="scan"])')
				.evaluateAll((links) => links.map((link) => link.getAttribute("data-tab")!));
			expect(ids.length).toBeGreaterThan(1);
			for (const id of [...ids.slice(1), ids[0]]) {
				const tab = tabs().locator(`[data-tab="${id}"]`);
				await tab.click();
				await expect.poll(() => tab.getAttribute("aria-current")).toBe("page");
				await quiet(page);
				await expectOneHeading();
				expect(await page.getByRole("region", { name: /^Notifications/ }).count(), id).toBe(1);
			}
			expect(app.path()).toBe(home);
			expect(feeds).toEqual([feed]);
			// The planner's bell stays subscribed while its app bar changes from tab to tab.
			expect(shellStreams).toBe(home === "/planner" ? 1 : 0);
		} finally {
			page.off("request", asked);
		}
	});

	test("leads back from a record with its app bar", async () => {
		const { page } = app;
		await app.go(list);
		const back = bar().locator('[data-back="before"]');
		await page.locator(record).first().click();
		await page.waitForURL((url) => url.pathname.startsWith(`${list}/`));
		await back.waitFor();
		await expectOneHeading();
		expect(await back.getAttribute("aria-label")).toBeTruthy();
		await back.click();
		await page.waitForURL((url) => url.pathname === list);
		await page.locator(record).first().waitFor();
		await expectOneHeading();
	});

	test("prints the page without its bars", async () => {
		const { page } = app;
		await app.go(list);
		await page.locator(record).first().waitFor();
		await page.emulateMedia({ media: "print" });
		try {
			expect(await bar().isVisible()).toBe(false);
			expect(await tabs().isVisible()).toBe(false);
			expect(await page.locator(record).first().isVisible()).toBe(true);
		} finally {
			await page.emulateMedia({ media: null });
		}
	});

	test("has a scanner with its own heading, which closes to where it was opened", async () => {
		const { page } = app;
		// The planner's is under More.
		const from = home === "/planner" ? "/planner/more" : home;
		await app.go(from);
		await page.locator(`a[href$="${home}/scan"]`).first().click();
		const scanner = page.getByRole("dialog", { name: "Scan a QR code" });
		await scanner.getByRole("heading", { level: 1, name: "Scan a QR code" }).waitFor();
		expect(await page.locator("h1").count()).toBe(1);
		await scanner.getByRole("button", { name: "Close the scanner" }).click();
		await page.waitForURL((url) => url.pathname === from);
		await scanner.waitFor({ state: "detached" });
		await expectOneHeading();
	});
});
