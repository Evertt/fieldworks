/**
 * Recovery after a failed query or a render error. The e2e-only crash switch
 * (`#lib/errors/crash-switch.ts`) makes a page or a module's part throw on demand.
 * See `classify.spec.ts` and `error-boundary.svelte.spec.ts` for which errors retry and when.
 */
import { describe, expect, test } from "vite-plus/test";

import { isRemote, organizations, useApp, value } from "./app.ts";

const app = useApp();

const resetToast = "Something went wrong, so it was loaded again.";
const maintenance = "maintenance/dashboard.cards/maintenance";

/** Makes `where` (`page:dashboard`, `part:<contribution id>`) throw on its next `times` mounts. */
const crash = (where: string, times: number) =>
	app.page.evaluate(
		([key, value]) => sessionStorage.setItem(key, value),
		[`fieldworks:crash:${where}`, String(times)],
	);

/** Stops the crashes a test asked for. */
const stopCrashing = () => app.page.evaluate(() => sessionStorage.clear());

const sidebar = () => app.page.locator('[data-sidebar="content"]');

/** To the dashboard from another page, through the sidebar. */
async function openDashboard() {
	await sidebar().getByRole("link", { name: "Dashboard" }).click();
	await app.page.waitForURL((url) => url.pathname === "/");
}

/** The dashboard's own heading ("Good morning, …"). */
const greeting = () => app.page.getByRole("heading", { level: 1, name: /^Good / });
/** An error page's view, of an unknown error. */
const failed = () => app.page.locator('[data-error-kind="unknown"]');

describe("a page that crashes", () => {
	async function expectAutomaticRecovery() {
		await app.expectingErrors(async () => {
			await openDashboard();
			await app.toast(resetToast);
			await greeting().waitFor();
		});
		expect(await failed().count()).toBe(0);
	}

	test("once loads again by itself, with a toast", async () => {
		await app.go("/orders");
		await crash("page:dashboard", 1);
		await expectAutomaticRecovery();
	});

	test("a failed dashboard query retries once even when the shell is slow", async () => {
		const { page } = app;
		await app.go("/orders");
		// Keep a layout query pending until the dashboard retries. This ordering
		// used to send the dashboard into a loop of requests.
		const retried = Promise.withResolvers<void>();
		let reads = 0;
		await page.route(
			(url) => isRemote(url.href, "getTheme"),
			async (route) => {
				await retried.promise;
				await route.continue();
			},
		);
		await page.route(
			(url) => isRemote(url.href, "getDashboard"),
			async (route) => {
				reads++;
				if (reads === 1) {
					await route.fulfill({
						status: 500,
						json: { type: "error", error: { message: "Dashboard unavailable" } },
					});
				} else {
					await route.continue();
					retried.resolve();
				}
			},
		);
		try {
			await expectAutomaticRecovery();
			expect(reads).toBe(2);
		} finally {
			retried.resolve();
			await page.unrouteAll({ behavior: "wait" });
		}
	});

	test("again and again says so inside the shell; Try again loads it once it works", async () => {
		await app.go("/orders");
		await crash("page:dashboard", 99);
		await app.expectingErrors(async () => {
			await openDashboard();
			await failed().waitFor();
		});

		expect(await failed().textContent()).toContain("Something went wrong");
		expect(await failed().locator("[data-error-id]").textContent()).toMatch(/^[0-9a-f-]{36}$/);
		for (const name of ["Try again", "Reload"]) {
			expect(await failed().getByRole("button", { name }).count(), name).toBe(1);
		}
		expect(await failed().getByRole("link", { name: "Back to the dashboard" }).count()).toBe(1);
		// Inside the shell: the sidebar is still there.
		expect(await sidebar().getByRole("link", { name: "Orders" }).count()).toBeGreaterThan(0);

		await stopCrashing();
		await failed().getByRole("button", { name: "Try again" }).click();
		await greeting().waitFor();
		expect(await failed().count()).toBe(0);
	});
});

test("a module's part that crashes shows its card, while the page around it works", async () => {
	await app.go("/orders");
	await crash(`part:${maintenance}`, 99);
	const card = app.page.locator(`[data-extension-failed="${maintenance}"]`);
	await app.expectingErrors(async () => {
		await openDashboard();
		// It tried once by itself, then gave up.
		await app.toast(resetToast);
		await card.waitFor();
	});

	expect(await card.textContent()).toContain("Couldn't load what Maintenance plans adds here.");
	await greeting().waitFor();
	expect(await failed().count()).toBe(0);

	await stopCrashing();
	await card.getByRole("button", { name: "Try again" }).click();
	await card.waitFor({ state: "detached" });
	expect(await app.page.locator("[data-extension-failed]").count()).toBe(0);
});

test("a failed order form part refuses the save and says what failed", async () => {
	const number = await value<string>(
		`select number from "order" where organization_id = ? and status = 'quote' limit 1`,
		[organizations.north.id],
	);
	const id = "materials/orders.form/lines";
	await app.go("/orders");
	await crash(`part:${id}`, 99);
	try {
		await app.expectingErrors(async () => {
			await app.go(`/orders/${number}/edit`);
			await app.page.locator(`[data-extension-failed="${id}"]`).waitFor({ timeout: 10000 });
			await app.page.getByRole("button", { name: "Save order" }).click();
			await expect
				.poll(() => app.page.locator("main").innerText())
				.toContain("Part of the form couldn't load");
			expect(app.path()).toBe(`/orders/${number}/edit`);
		});
	} finally {
		await stopCrashing();
	}
});
