/**
 * The office's and planner's bells show the same notifications. A customer report puts a dot on
 * both, and each links to its own order page. Assigning an order puts a dot on the engineer's bell. Which entries
 * ring whose bell, the read state and the tenant's limits are in the server spec
 * (`src/tests/unit/lib/server/notifications/notifications.spec.ts`).
 */
import type { Page } from "playwright";
import { expect, test } from "vite-plus/test";

import { baseURL, hydrated, mobileViewport, organizations, rows, useApp, users } from "./app.ts";
import { signedInPage } from "./portal-helpers.ts";

const { shltr } = organizations;
const app = useApp({ user: users.shltrPlanner });

const bell = (page: Page) => page.locator("[data-notification-bell]");
const dot = (page: Page) => page.locator("[data-notification-dot]");

/** Opens the bell's tray and waits for its entries (or that there are none), then closes it. */
async function readTray(page: Page, steps: () => Promise<void> = async () => {}) {
	await bell(page).click();
	// Read afresh each time it opens: busy until then.
	await page
		.locator('[data-notification-tray][aria-busy="false"] :is(li, [data-slot=empty])')
		.first()
		.waitFor();
	await steps();
	await page.keyboard.press("Escape");
	await page.locator("[data-notification-tray]").waitFor({ state: "detached" });
}

async function reportBreakdown() {
	const { page: customer } = await signedInPage(app, users.riedel);
	try {
		await customer.setViewportSize(mobileViewport);
		await customer.goto(`${baseURL}/portal/report`);
		await hydrated(customer);
		const unit = customer.getByLabel("Unit");
		const [choice] = await unit
			.locator("option:not([value=''])")
			.evaluateAll((options) =>
				options.slice(0, 1).map((option) => (option as HTMLOptionElement).value),
			);
		await unit.selectOption(choice);
		await customer.getByLabel("Description").fill("De roldeur blijft hangen.");
		await customer
			.getByRole("group", { name: "Urgency" })
			.getByRole("button", { name: "Standstill" })
			.click();
		await customer.getByRole("button", { name: "Send report" }).click();
		await customer.waitForURL((url) => url.pathname.startsWith("/portal/orders/"));
	} finally {
		await customer.context().close();
	}
	const [reported] = await rows<{ number: string }>(
		`select o.number from "order" o join order_request r on r.order_id = o.id
		 where o.organization_id = ? order by o.id desc limit 1`,
		[shltr.id],
	);
	return reported.number;
}

test.each([
	{ shell: "office", home: "/", orders: "/orders" },
	{ shell: "planner", home: "/planner", orders: "/planner" },
])(
	"the $shell bell links a new report to its order and keeps it read",
	async ({ shell, home, orders }) => {
		const { page } = app;
		await app.go(home);
		// What the seed left unread is seen first.
		await readTray(page);
		await expect.poll(() => dot(page).count()).toBe(0);
		const number = await reportBreakdown();

		// The live counts bring the dot, without a reload.
		await dot(page).waitFor();
		expect(await bell(page).getAttribute("aria-label")).toBe("Show notifications, 1 new");
		await readTray(page, async () => {
			const entry = page.locator("[data-notification][data-unread]");
			await expect.poll(() => entry.count()).toBe(1);
			expect(await entry.locator(`a[href="${orders}/${number}"]`).innerText()).toContain(number);
			expect(await entry.getByText("Customer report").count()).toBe(1);
			const activity = page
				.locator('[data-slot="popover-content"]')
				.getByRole("link", { name: "All activity" });
			if (shell === "office") expect(await activity.getAttribute("href")).toBe("/activity");
			else expect(await activity.count()).toBe(0);
			await expect.poll(() => dot(page).count()).toBe(0);
		});
		if (shell === "planner") {
			await page.locator('[data-tab="more"]').click();
			await page.waitForURL("**/planner/more");
			await bell(page).waitFor();
			expect(await dot(page).count()).toBe(0);
		}
		// Read: it stays read after a reload.
		await app.go(home);
		expect(await dot(page).count()).toBe(0);
	},
);

test("an order the office assigns to the engineer puts a dot on their bell in the portal", async () => {
	const [lev] = await rows<{ id: number }>(
		`select e.id from engineer e join user u on u.id = e.user_id
		 where u.email = ? and e.organization_id = ?`,
		[users.shltrEngineer, shltr.id],
	);
	const [order] = await rows<{ number: string }>(
		`select number from "order" where organization_id = ? and status in ('quote', 'scheduled')
		 and (engineer_id is null or engineer_id <> ?) order by id desc limit 1`,
		[shltr.id, lev.id],
	);
	const { page: engineer } = await signedInPage(app, users.shltrEngineer);
	try {
		await readTray(engineer);
		await expect.poll(() => dot(engineer).count()).toBe(0);

		await app.go(`/orders/${order.number}/edit`);
		await app.page.getByLabel("Engineer", { exact: true }).selectOption(String(lev.id));
		await app.page.getByRole("button", { name: "Save order" }).click();
		await app.page.waitForURL((url) => url.pathname === `/orders/${order.number}`);

		await dot(engineer).waitFor();
		await readTray(engineer, async () => {
			const unread = engineer.locator("[data-notification][data-unread]");
			const entry = unread.filter({ hasText: order.number });
			expect(await entry.count()).toBe(1);
			expect(await entry.innerText()).toContain("Assigned to you");
			// Linked to its page in the portal.
			expect(await entry.getByRole("link", { name: order.number }).getAttribute("href")).toBe(
				`/my/${order.number}`,
			);
		});
		await expect.poll(() => dot(engineer).count()).toBe(0);
	} finally {
		await engineer.context().close();
	}
});
