/**
 * Undo of a bulk status change: the toast's button puts the units back in the list and marks the
 * change undone in their history, another planner's list follows without a reload, and so does the
 * page of a unit that was opened meanwhile; after a reload the offer is still there, with less time
 * left. What `undo` puts back and refuses, also for another tenant, is `server/undo/undo.spec.ts`'s;
 * the toast's time, its shortcut and what it says are `undo-toast.svelte.spec.ts`'s.
 */
import type { Page } from "playwright";
import { beforeAll, describe, expect, test } from "vite-plus/test";

import { type App, organizations, quiet, rows, useApp, users } from "./app.ts";

const { north } = organizations;
const app = useApp({ user: users.planner });
/** Anouk, the admin, who has the same list open. */
const anouk = useApp();

/** A customer with three units in operation, which one page of its list shows. */
let customer: string;
let units: { id: number; serial: string }[];

beforeAll(async () => {
	const [found] = await rows<{ id: number; code: string }>(
		`select c.id, c.code from customer c join equipment e on e.customer_id = c.id
		 where c.organization_id = ? group by c.id
		 having sum(e.status = 'operational') >= 3 and count(*) < 50 order by c.id desc limit 1`,
		[north.id],
	);
	customer = found.code;
	units = await rows(
		`select id, serial_number as serial from equipment
		 where customer_id = ? and status = 'operational' order by serial_number limit 3`,
		[found.id],
	);
});

const list = () => `/equipment?customer=${customer}`;
const statusesOf = async (picked: { id: number }[]) =>
	(
		await rows<{ status: string }>(
			`select status from equipment where id in (${picked.map(() => "?").join(", ")})`,
			picked.map(({ id }) => id),
		)
	).map(({ status }) => status);

const row = (page: Page, serial: string) =>
	page.locator('[data-slot="data-table"] tbody tr', { hasText: serial });
/** Waits until the list on `page` shows `picked` with the status `label`. */
async function shows(page: Page, picked: { serial: string }[], label: string) {
	for (const { serial } of picked) {
		await expect.poll(() => row(page, serial).innerText()).toContain(label);
	}
}

const toastSaying = (text: string) =>
	app.page.locator("[data-sonner-toast]").filter({ hasText: text });
const undo = (text: string) => toastSaying(text).getByRole("button", { name: "Undo" });

/** Marks the page, to tell that it wasn't reloaded (the mark would be gone). */
const mark = (page: Page) => page.evaluate(() => Object.assign(window, { undoMarker: true }));
const marked = (page: Page) => page.evaluate(() => "undoMarker" in window);

/** Opens the list and takes `picked` out of operation with its bulk action. */
async function decommission({ page, go }: App, picked: { id: number; serial: string }[]) {
	await go(list());
	for (const { serial } of picked) {
		await row(page, serial).getByRole("checkbox", { name: "Select row" }).click();
	}
	await page
		.getByRole("region", { name: "Actions on the selected rows" })
		.getByRole("button", { name: "Change status" })
		.click();
	const dialog = page.getByRole("alertdialog");
	await dialog.getByLabel("Status").selectOption({ label: "Decommissioned" });
	await dialog.getByRole("button", { name: "Apply" }).click();
	await undo(`${picked.length} updated`).waitFor();
	expect(new Set(await statusesOf(picked))).toEqual(new Set(["decommissioned"]));
}

/** The open page's history entry of the change, marked undone. */
const undoneEntry = () =>
	app.page
		.locator("[data-activity]", { hasText: "Decommissioned" })
		.filter({ has: app.page.locator('[data-slot="badge"]', { hasText: /^Undone$/ }) });

describe("in North", () => {
	test("Undo puts two units back, in another planner's list too, and in their history", async () => {
		const { page } = app;
		const picked = units.slice(0, 2);
		await anouk.go(list());
		await mark(anouk.page);
		await shows(anouk.page, picked, "Operational");

		await decommission(app, picked);
		await shows(page, picked, "Decommissioned");
		await shows(anouk.page, picked, "Decommissioned");

		await undo("2 updated").click();
		await app.toast("Undone");
		await shows(page, picked, "Operational");
		await shows(anouk.page, picked, "Operational");
		expect(await marked(anouk.page)).toBe(true);
		expect(await statusesOf(picked)).toEqual(["operational", "operational"]);

		await app.go(`/equipment/${picked[0].serial}`);
		await undoneEntry().first().waitFor();
	});

	test("a unit opened after the change follows its undo, without a reload", async () => {
		const { page } = app;
		await decommission(app, units);
		const [{ serial }] = units;
		await row(page, serial).locator(`a[href="/equipment/${serial}"]`).first().click();
		await page.waitForURL((url) => url.pathname === `/equipment/${serial}`);
		const status = (label: string) =>
			page.locator('main [data-slot="badge"]').getByText(label, { exact: true }).first();
		await status("Decommissioned").waitFor();
		await quiet(page);
		await mark(page);
		const before = await undoneEntry().count();

		await undo("3 updated").click();
		await app.toast("Undone");
		await status("Operational").waitFor();
		await expect.poll(() => undoneEntry().count()).toBe(before + 1);
		await page.locator("[data-activity]", { hasText: "undid a change" }).first().waitFor();
		expect(await marked(page)).toBe(true);
		expect(await statusesOf(units)).toEqual(["operational", "operational", "operational"]);
	});

	test("after a reload Undo is still there, for the time that's left", async () => {
		const { page } = app;
		const [unit] = units;
		await decommission(app, [unit]);
		const changed = Date.now();
		await page.waitForTimeout(2_000);
		await app.go(list());
		const again = `You just changed ${unit.serial}`;
		await undo(again).waitFor();
		// The ring starts where the window is.
		const gone = await undo(again)
			.locator(".ring")
			.evaluate((ring) => -Number.parseFloat(getComputedStyle(ring).animationDelay) * 1000);
		expect(gone).toBeGreaterThan(1_500);
		expect(gone).toBeLessThan(Date.now() - changed + 1_500);

		await undo(again).click();
		await app.toast("Undone");
		await shows(page, [unit], "Operational");
		expect(await statusesOf([unit])).toEqual(["operational"]);
	});
});
