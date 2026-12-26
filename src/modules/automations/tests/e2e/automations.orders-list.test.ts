/**
 * The tenant's own statuses as a column and a filter of the orders list. What it finds is
 * `../unit/server/orders-column.spec.ts`'s.
 */
import { expect, test } from "vite-plus/test";

import { organizations, rows, useApp } from "#e2e/app.ts";

const { north } = organizations;
const app = useApp();

test("the orders list filters by an own status, found by its name", async () => {
	const { page } = app;
	const [status] = await rows<{ id: number; name: string; orders: number }>(
		`select s.id, s.name, count(*) as orders from order_progress p
		 join progress_status s on s.id = p.status_id where p.organization_id = ?
		 and p.id = (select max(id) from order_progress where order_id = p.order_id)
		 group by s.id order by orders limit 1`,
		[north.id],
	);
	await app.go("/orders");
	await app.openFilter("Own status");
	await page.getByPlaceholder("Search statuses…").fill(status.name);
	await page.getByRole("option", { name: status.name }).click();
	await page.keyboard.press("Escape");
	await page.waitForURL((url) => url.searchParams.get("own-status") === String(status.id));
	await app.tableSettled();
	expect(await app.rowCount()).toBe(status.orders);
	await expect.poll(() => app.filterPill("Own status").innerText()).toContain(status.name);
	expect(await page.locator("tbody").innerText()).toContain(status.name);

	// The link opens the list that way.
	await app.go(`/orders?own-status=${status.id}`);
	expect(await app.rowCount()).toBe(status.orders);
});
