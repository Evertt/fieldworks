import { expect, test } from "vite-plus/test";

import { organizations, rows, useApp } from "#e2e/app.ts";

import { activeEngineers, dayKey, pageLocators, weekday } from "./helpers.ts";

const { north } = organizations;
const app = useApp();
const { cell, drag, openDialog } = pageLocators(app);

test("a job planned until Wednesday is on each day, moves as one, and its engineer gets a day of it", async () => {
	const { page } = app;
	const [engineer] = await activeEngineers(north.id);
	const [job] = await rows<{ id: number; number: string }>(
		`select id, number from "order" where organization_id = ? and scheduled_for is null
		 and status = 'quote' and id not in (select order_id from order_request) order by id limit 1`,
		[north.id],
	);
	// Next week, clear of the seeded one.
	const on = (index: number) => weekday(7 + index);
	const card = (index: number) =>
		cell(engineer.name, on(index)).locator(`[data-order="${job.number}"]`);
	await app.go(`/schedule?week=${dayKey(on(0))}`);
	const dialog = await openDialog(job.number);
	await dialog.getByLabel("Engineer", { exact: true }).selectOption(String(engineer.id));
	await dialog.getByLabel("Date", { exact: true }).fill(dayKey(on(0)));
	await dialog.getByLabel("Until (last day)").fill(dayKey(on(2)));
	await app.submit(dialog.getByRole("button", { name: "Schedule", exact: true }));
	await card(0).getByText("day 1 of 3").waitFor();
	await card(2).getByText("day 3 of 3").waitFor();

	// Its second day dropped on Wednesday: it runs Tuesday to Thursday.
	await drag(card(1), cell(engineer.name, on(2)));
	await card(3).getByText("day 3 of 3").waitFor();
	expect(await card(0).count()).toBe(0);

	// Moved in the dialog, its last day goes along.
	const again = await openDialog(job.number);
	await again.getByLabel("Date", { exact: true }).fill(dayKey(on(2)));
	await expect.poll(() => again.getByLabel("Until (last day)").inputValue()).toBe(dayKey(on(4)));
	await app.submit(again.getByRole("button", { name: "Schedule", exact: true }));
	await card(4).getByText("day 3 of 3").waitFor();
	expect(await card(1).count()).toBe(0);
	await drag(card(2), cell(engineer.name, on(1)));
	await card(3).getByText("day 3 of 3").waitFor();

	await app.go(`/orders/${job.number}`);
	await page.getByRole("button", { name: "Choose days" }).click();
	const days = page.getByRole("dialog");
	await days.getByLabel(`${engineer.name}, until`).fill(dayKey(on(1)));
	await app.submit(days.getByRole("button", { name: "Save" }));
	expect(
		await rows(`select from_day, until_day from order_worker_days where order_id = ?`, [job.id]),
	).toEqual([{ from_day: 0, until_day: 0 }]);
	await app.go(`/schedule?week=${dayKey(on(0))}`);
	await card(1).waitFor();
	expect(await card(2).count()).toBe(0);
});
