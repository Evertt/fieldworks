/**
 * The energy page of the customer portal: Riedel's contact reads their own site's figures and
 * door losses, read-only; and the office's energy pages aren't a contact's. That another
 * customer's contact sees none of Riedel's sites is `tests/unit/server/sites.spec.ts`'s.
 */
import { describe, expect, test } from "vite-plus/test";

import { isRemote, useApp } from "#e2e/app.ts";
import { openMoreTab } from "#e2e/portal-helpers.ts";

import { kwh, kwhToday, riedel } from "./helpers.ts";

const app = useApp({ user: "facilitair@riedel.example" });

describe("in the customer portal", () => {
	test("Riedel's contact reads their site's energy from the portal's More tab", async () => {
		const { page } = app;
		const { siteId } = await riedel();
		const queries: string[] = [];
		page.on("request", (request) => {
			if (isRemote(request.url(), "getClientEnergy")) queries.push(request.url());
		});
		await openMoreTab(page);
		await page
			.getByRole("navigation", { name: "Services" })
			.getByRole("link", { name: "Energy" })
			.click();
		await page.waitForURL((url) => url.pathname === "/energy/portal");
		const site = page.locator(`[data-client-site="${siteId}"]`);
		await site.waitFor();
		expect(
			await site.locator('[data-kpi="consumption"] [data-slot="card-title"]').textContent(),
		).toBe(kwh(await kwhToday(siteId)));
		expect(await site.locator("[data-comparison] [data-zone-row]").count()).toBe(8);
		// The zones as a phone app's rows, not the office's table that scrolls sideways.
		expect(await site.locator("[data-comparison] table").count()).toBe(0);
		expect(await site.locator("[data-comparison] [data-zone-row] [data-current]").count()).toBe(8);
		expect(await site.locator("[data-client-door]").count()).toBe(5);
		// Read-only: nothing to act on, no way into the office.
		expect(await site.getByRole("button").count()).toBe(0);
		expect(await site.locator('a[href^="/equipment"], a[href^="/energy/"]').count()).toBe(0);
		expect(queries.length).toBeGreaterThan(0);

		// The legend must leave the period description the width of the phone.
		for (const width of [375, 402]) {
			await page.setViewportSize({ width, height: 812 });
			const header = site.locator('[data-consumption-chart] [data-slot="card-header"]');
			const title = (await header.locator('[data-slot="card-title"]').boundingBox())!;
			const period = (await header.locator('[data-slot="card-description"]').boundingBox())!;
			const legend = (await header.locator("ul").boundingBox())!;
			expect(period.y).toBeGreaterThanOrEqual(title.y + title.height - 1);
			expect(legend.y).toBeGreaterThanOrEqual(period.y + period.height - 1);
			expect(legend.x + legend.width).toBeLessThanOrEqual(width);
		}

		await page.getByRole("link", { name: "This month", exact: true }).click();
		await page.waitForURL((url) => url.searchParams.get("period") === "month");
		await site.getByText("Consumption this month").waitFor();
	});

	test("the office's energy pages aren't a contact's", async () => {
		const { page } = app;
		const { siteId } = await riedel();
		await app.expectingErrors(() => app.go(`/energy/${siteId}`));
		expect(await page.locator("[data-main-meter]").count()).toBe(0);
		expect(await page.locator("[data-alerts]").count()).toBe(0);
	});
});
