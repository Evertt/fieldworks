/**
 * Undo of a bulk delete, which still asks first, and of a bulk status change: the toast's button puts the units back in the list and marks the
 * change undone in their history, another planner's list follows without a reload, and so does the
 * page of a unit that was opened meanwhile, also one whose feed of changes missed the undo; after a
 * reload the offer is still there, with less time left. What `undo` puts back and refuses, also for
 * another tenant, is `server/undo/undo.spec.ts`'s; the toast's time, its shortcut and what it says
 * are `undo-toast.svelte.spec.ts`'s.
 */
import type { Page } from "playwright";
import { afterEach, beforeAll, describe, expect, test } from "vite-plus/test";

import { type App, fixture, organizations, quiet, rows, useApp, users } from "./app.ts";

const { north } = organizations;
const app = useApp({ user: users.planner });
/** Anouk, the admin, who has the same list open. */
const anouk = useApp();

/** A customer with three units in operation, which one page of its list shows. */
let customer: string;
let units: { id: number; serial: string }[];

beforeAll(async () => {
	const [found] = await rows<{ id: number; code: string }>(
		`select c.id, c.code from customer c join equipment e
		   on e.customer_id = c.id and e.organization_id = c.organization_id
		 where c.organization_id = ? group by c.id
		 having sum(e.status = 'operational') >= 3 and count(*) < 50 order by c.id desc limit 1`,
		[north.id],
	);
	customer = found.code;
	units = await rows(
		`select id, serial_number as serial from equipment
		 where organization_id = ? and customer_id = ? and status = 'operational'
		 order by serial_number limit 3`,
		[north.id, found.id],
	);
});

// A test that failed between its change and its undo leaves the next one its units as they were.
afterEach(async () => {
	await fixture(
		`update equipment set status = 'operational'
		 where organization_id = ? and id in (${units.map(() => "?").join(", ")})`,
		[north.id, ...units.map(({ id }) => id)],
	);
});

const list = () => `/equipment?customer=${customer}`;
const statusesOf = async (picked: { id: number }[]) =>
	(
		await rows<{ status: string }>(
			`select status from equipment
			 where organization_id = ? and id in (${picked.map(() => "?").join(", ")})`,
			[north.id, ...picked.map(({ id }) => id)],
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

/** The status badge on a unit's page. */
const status = (page: Page, label: string) =>
	page.locator('main [data-slot="badge"]').getByText(label, { exact: true }).first();

/**
 * Lets the documents `page` opens from now on lose their feed of changes, as when the connection
 * drops: `cut()` ends its stream and holds the ones that would follow it, until `restore()`.
 */
async function breakableFeed(page: Page) {
	await page.addInitScript(() => {
		const original = window.fetch;
		const streams: ReadableStreamDefaultController<Uint8Array>[] = [];
		let back = Promise.withResolvers<void>();
		back.resolve();
		Object.assign(window, {
			cutFeed() {
				back = Promise.withResolvers<void>();
				for (const stream of streams.splice(0)) stream.error(new TypeError("Failed to fetch"));
			},
			restoreFeed: () => back.resolve(),
		});
		window.fetch = async (...request) => {
			const url = request[0] instanceof Request ? request[0].url : String(request[0]);
			if (!url.includes("watchTenantChanges")) return original(...request);
			await back.promise;
			const response = await original(...request);
			const reader = response.body!.getReader();
			const body = new ReadableStream<Uint8Array>({
				async start(controller) {
					streams.push(controller);
					try {
						for (let read = await reader.read(); !read.done; read = await reader.read()) {
							controller.enqueue(read.value);
						}
						controller.close();
					} catch {
						// Cut already, or the page let go of it.
					}
				},
				cancel: (reason) => reader.cancel(reason),
			});
			return new Response(body, response);
		};
	});
	type Feed = { cutFeed: () => void; restoreFeed: () => void };
	return {
		cut: () => page.evaluate(() => (window as unknown as Feed).cutFeed()),
		restore: () => page.evaluate(() => (window as unknown as Feed).restoreFeed()),
	};
}

/** The open page's history entry of the change, marked undone. */
const undoneEntry = (page = app.page) =>
	page
		.locator("[data-activity]", { hasText: "Decommissioned" })
		.filter({ has: page.locator('[data-slot="badge"]', { hasText: /^Undone$/ }) });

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
		await status(page, "Decommissioned").waitFor();
		await quiet(page);
		await mark(page);
		const before = await undoneEntry().count();

		await undo("3 updated").click();
		await app.toast("Undone");
		await status(page, "Operational").waitFor();
		await expect.poll(() => undoneEntry().count()).toBe(before + 1);
		await page.locator("[data-activity]", { hasText: "undid a change" }).first().waitFor();
		expect(await marked(page)).toBe(true);
		expect(await statusesOf(units)).toEqual(["operational", "operational", "operational"]);
	});

	test("a unit's page that missed the undo follows once its feed is back", async () => {
		const picked = units.slice(0, 2);
		await decommission(app, picked);
		const other = await app.anotherTab();
		try {
			const feed = await breakableFeed(other);
			await other.goto(new URL(`/equipment/${picked[0].serial}`, app.page.url()).href);
			await status(other, "Decommissioned").waitFor();
			await quiet(other);
			await mark(other);
			const before = await undoneEntry(other).count();
			await feed.cut();

			await undo("2 updated").click();
			await app.toast("Undone");
			expect(await statusesOf(picked)).toEqual(["operational", "operational"]);
			expect(await status(other, "Decommissioned").count()).toBe(1);

			await feed.restore();
			await status(other, "Operational").waitFor();
			await expect.poll(() => undoneEntry(other).count()).toBe(before + 1);
			expect(await marked(other)).toBe(true);
		} finally {
			await other.context().close();
		}
	});

	test("a page whose record didn't change stays as it is once its feed is back", async () => {
		// Of another customer: nothing changed it since the server started.
		const [{ serial }] = await rows<{ serial: string }>(
			`select serial_number as serial from equipment
			 where organization_id = ? and id not in (${units.map(() => "?").join(", ")})
			 order by id limit 1`,
			[north.id, ...units.map(({ id }) => id)],
		);
		const other = await app.anotherTab();
		try {
			const feed = await breakableFeed(other);
			await other.goto(new URL(`/equipment/${serial}`, app.page.url()).href);
			await quiet(other);
			await feed.cut();
			let asked = 0;
			other.on("request", (request) => {
				if (/\/getEquipment(\?|$)/.test(request.url())) asked++;
			});
			const back = other.waitForResponse(/watchTenantChanges/);
			await feed.restore();
			await back;
			// Reading the page again reconnects the feed, so doing that here could go round and round.
			await other.waitForTimeout(5_000);
			expect(asked).toBe(0);
		} finally {
			await other.context().close();
		}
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

	test("a bulk delete still asks, and Undo puts the units back in the list", async () => {
		const { page } = app;
		// A customer with two units that never had an order, which would refuse the delete.
		const spare = `from equipment e join customer c on c.id = e.customer_id
			where e.organization_id = ? and not exists
				(select 1 from order_unit u where u.equipment_id = e.id)`;
		const [{ code }] = await rows<{ code: string }>(
			`select c.code ${spare} group by c.id having count(*) >= 2 order by c.id limit 1`,
			[north.id],
		);
		const picked = await rows<{ id: number; serial: string }>(
			`select e.id, e.serial_number as serial ${spare} and c.code = ? order by e.id limit 2`,
			[north.id, code],
		);
		await app.go(`/equipment?customer=${code}`);
		await app.tableSettled();
		for (const { serial } of picked) {
			await row(page, serial).getByRole("checkbox", { name: "Select row" }).click();
		}
		await page
			.getByRole("region", { name: "Actions on the selected rows" })
			.getByRole("button", { name: "Delete" })
			.click();
		const dialog = page.getByRole("alertdialog");
		await dialog.waitFor();
		expect(await dialog.innerText()).not.toContain("permanently");
		expect(await statusesOf(picked)).toHaveLength(2);
		await dialog.getByRole("button", { name: "Delete" }).click();
		await undo("2 deleted").waitFor();
		expect(await statusesOf(picked)).toEqual([]);
		for (const { serial } of picked) await row(page, serial).waitFor({ state: "detached" });

		await undo("2 deleted").click();
		await app.toast("Undone");
		for (const { serial } of picked) await row(page, serial).waitFor();
		expect(await statusesOf(picked)).toHaveLength(2);
	});
});
