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

		// Where the focus was is gone: it goes on in the card.
		await expect
			.poll(() => page.evaluate(() => !!document.activeElement?.closest("[data-photos-card]")))
			.toBe(true);

		await addRow(page).getByRole("button", { name: "Time", exact: true }).click();
		const dialog = page.getByRole("dialog");
		await dialog.waitFor();
		const toggle = dialog.getByRole("switch", { name: "Return trip" });
		expect(await toggle.isChecked()).toBe(false);
		await toggle.click();
		expect(await dialog.getByRole("checkbox", { name: /single-job/ }).count()).toBe(0);
		expect(await dialog.getByLabel("Travel back (minutes)").inputValue()).toBe("");
		await dialog.getByRole("button", { name: "Cancel" }).click();
		await dialog.waitFor({ state: "hidden" });
		await expect
			.poll(() => page.evaluate(() => !!document.activeElement?.closest("[data-time-card]")))
			.toBe(true);
	});

	test("brings a card once the same user adds its first thing in another tab", async () => {
		await app.go(`/orders/${order.number}`);
		const { page } = app;
		const cost = page.getByText("PO-778", { exact: false });
		expect(await cost.count()).toBe(0);
		const other = await page.context().newPage();
		try {
			await other.goto(page.url());
			await addRow(other).getByRole("button", { name: "Supplier cost", exact: true }).click();
			const dialog = other.getByRole("dialog");
			await dialog.getByLabel("Supplier's reference").fill("PO-778");
			await dialog.getByLabel("Supplier", { exact: true }).fill("Doorparts");
			await dialog.getByLabel("Cost excluding VAT").fill("12.50");
			await dialog.getByRole("button", { name: "Save" }).click();
			await dialog.waitFor({ state: "hidden" });
		} finally {
			await other.close();
		}
		await cost.first().waitFor();
	});

	test("keeps the status, also in its menu, when a change is refused", async () => {
		await app.go(`/orders/${order.number}`);
		// Elsewhere it moved on, which this page hasn't heard yet.
		await rows(`update "order" set status = 'on_the_way' where id = ?`, [order.id]);
		await app.expectingErrors(async () => {
			await status("In progress").click();
			await app.page.getByRole("option", { name: "Completed" }).click();
			await app.toast("The order is on the way by now");
		});
		expect(await value(`select status from "order" where id = ?`, [order.id])).toBe("on_the_way");
		await status("In progress").click();
		expect(
			await app.page.getByRole("option", { name: "In progress" }).getAttribute("aria-selected"),
		).toBe("true");
		await app.page.keyboard.press("Escape");
		await rows(`update "order" set status = 'in_progress' where id = ?`, [order.id]);
	});

	test("shows no steps once cancelled", async () => {
		await app.go(`/orders/${order.number}`);
		await status("In progress").click();
		await app.page.getByRole("option", { name: "Cancelled" }).click();
		await status("Cancelled").waitFor();
		await expect.poll(() => steps().count()).toBe(0);
	});
});
