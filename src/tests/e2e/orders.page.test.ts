/**
 * An order's page: its steps with who does it and when, its status set from its badge, and what it
 * doesn't have yet under "Add", whose card opens ready to fill in. Which steps an order shows is
 * `orders/detail/progress.spec.ts`'s; the modules' buttons are their own tests'.
 */
import { beforeAll, describe, expect, test } from "vite-plus/test";

import { addRow, organizations, rows, useApp, users, value } from "./app.ts";

const { north } = organizations;
const app = useApp({ user: users.planner });

/** A scheduled order nobody worked on yet. */
let order: { id: number; number: string; engineer: string };

beforeAll(async () => {
	[order] = await rows<typeof order>(
		`select o.id, o.number, e.name as engineer from "order" o
		 join engineer e on e.id = o.engineer_id
		 where o.organization_id = ? and o.status = 'scheduled'
		   and not exists (select 1 from order_time t where t.order_id = o.id)
		   and not exists (select 1 from order_photo p where p.order_id = o.id)
		   and not exists (select 1 from order_request r where r.order_id = o.id)
		 order by o.id limit 1`,
		[north.id],
	);
	expect(order).toBeDefined();
});

const steps = () => app.page.locator("[data-order-steps]");
const status = (label: string) =>
	app.page.getByRole("button", { name: `Change status of ${order.number}: ${label}` });

describe("an order's page, in North", () => {
	test("shows how far the order is, who does it, and follows its status", async () => {
		await app.go(`/orders/${order.number}`);
		expect(await steps().locator("[aria-current=step]").innerText()).toContain("Scheduled");
		expect(await steps().locator("[data-progress-engineer]").innerText()).toContain(order.engineer);

		await status("Scheduled").click();
		await app.page.getByRole("option", { name: "In progress" }).click();
		await status("In progress").waitFor();
		await expect
			.poll(() => steps().locator("[aria-current=step]").innerText())
			.toContain("In progress");
		expect(await value(`select status from "order" where id = ?`, [order.id])).toBe("in_progress");
	});

	test("offers what it doesn't have yet under Add, and opens it ready to fill in", async () => {
		await app.go(`/orders/${order.number}`);
		const { page } = app;
		expect(await page.locator("[data-photos-card]").count()).toBe(0);
		await addRow(page).getByRole("button", { name: "Photos", exact: true }).click();
		await page.locator("[data-photos-card]").waitFor();
		expect(await addRow(page).getByRole("button", { name: "Photos", exact: true }).count()).toBe(0);

		await addRow(page).getByRole("button", { name: "Time", exact: true }).click();
		await page.getByRole("dialog").waitFor();
	});

	test("shows no steps once cancelled", async () => {
		await app.go(`/orders/${order.number}`);
		await status("In progress").click();
		await app.page.getByRole("option", { name: "Cancelled" }).click();
		await status("Cancelled").waitFor();
		await expect.poll(() => steps().count()).toBe(0);
	});
});
