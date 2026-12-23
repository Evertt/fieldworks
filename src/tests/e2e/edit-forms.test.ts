/**
 * An edit page reached within the app reads its record afresh before it shows the form
 * (`EditedRecord`). What was typed on an earlier visit has to outlive that wait: also when the page
 * is left again during it. That the form shows a change made elsewhere is
 * `record-previews.test.ts`'s, and what a draft does after a save `orders.live.test.ts`'s.
 */
import type { Page } from "playwright";
import { afterEach, describe, expect, test } from "vite-plus/test";

import { fixture, organizations, quiet, useApp, value } from "./app.ts";
import { isRemote } from "./remote-functions.ts";

const { north } = organizations;
const app = useApp();

const newest = (column: string, table: string, more = "") =>
	value<string | number>(
		`select ${column} from "${table}" where organization_id = ? ${more} order by id desc limit 1`,
		[north.id],
	);

/** Follows a link to `path` (without a new document), as one on the page would. */
async function follow(page: Page, path: string) {
	await page.evaluate((href) => {
		const link = Object.assign(document.createElement("a"), { href });
		document.body.append(link);
		link.click();
		link.remove();
	}, path);
	await page.waitForURL((url) => url.pathname === path);
	await quiet(page);
}

afterEach(async () => {
	await app.page.unrouteAll({ behavior: "ignoreErrors" });
});

describe.each([
	{
		type: "customer",
		field: "City",
		query: "getCustomer",
		path: async () => `/customers/${await newest("code", "customer")}`,
	},
	{
		type: "unit",
		field: "Model",
		query: "getEquipment",
		path: async () => `/equipment/${await newest("serial_number", "equipment")}`,
	},
	{
		type: "engineer",
		field: "Phone",
		query: "getEngineer",
		path: async () => `/engineers/${await newest("id", "engineer")}`,
	},
	{
		type: "order",
		field: "Description",
		query: "getOrder",
		path: async () => `/orders/${await newest("number", "order", "and status = 'scheduled'")}`,
	},
])("the edit form of a $type", ({ field, query, path }) => {
	test("keeps what was typed when it's left again before the form is back", async () => {
		const { page } = app;
		const record = await path();
		const input = page.getByLabel(field, { exact: true });
		await app.go(`${record}/edit`);
		await input.fill("Typed 123");
		await follow(page, record);
		// On a slow machine the form is still there once the address has changed.
		await input.waitFor({ state: "detached" });

		const release = Promise.withResolvers<void>();
		await page.route(
			(url) => isRemote(url.href, query),
			async (route) => {
				await release.promise;
				await route.continue().catch(() => {});
			},
		);
		await page.goBack();
		await page.waitForURL((url) => url.pathname === `${record}/edit`);
		await page.locator("[role=status][aria-label]").first().waitFor();
		expect(await input.count()).toBe(0);
		await page.goForward();
		await page.waitForURL((url) => url.pathname === record);
		release.resolve();
		await quiet(page);

		await page.goBack();
		await page.waitForURL((url) => url.pathname === `${record}/edit`);
		await input.waitFor();
		await expect.poll(() => input.inputValue()).toBe("Typed 123");
	});
});

test("a draft outlives a visit while its order is locked, and the lock follows the order", async () => {
	const { page } = app;
	const id = Number(await newest("id", "order", "and status = 'completed'"));
	const order = `/orders/${await value<string>('select number from "order" where id = ?', [id])}`;
	const setStatus = (status: string) =>
		fixture('update "order" set status = ? where id = ?', [status, id]);
	const input = page.getByLabel("Description", { exact: true });
	const locked = page.getByRole("link", { name: "Back to the order" });
	await app.go(`${order}/edit`);
	await input.fill("Typed 123");
	await follow(page, order);
	try {
		await setStatus("invoiced");
		await page.goBack();
		await locked.waitFor();
		expect(await input.count()).toBe(0);
		await page.goForward();
		await page.waitForURL((url) => url.pathname === order);
		await quiet(page);
	} finally {
		await setStatus("completed");
	}
	await page.goBack();
	await input.waitFor();
	await expect.poll(() => input.inputValue()).toBe("Typed 123");
});

test("a draft stays out of another unit that got its serial number", async () => {
	const { page } = app;
	const id = Number(await newest("id", "equipment"));
	const serial = await value<string>("select serial_number from equipment where id = ?", [id]);
	const other = Number(await newest("id", "equipment", `and id <> ${id}`));
	const otherSerial = await value<string>("select serial_number from equipment where id = ?", [
		other,
	]);
	const rename = (unit: number, name: string) =>
		fixture("update equipment set serial_number = ? where id = ?", [name, unit]);
	const input = page.getByLabel("Model", { exact: true });
	await app.go(`/equipment/${serial}/edit`);
	await input.fill("Typed 123");
	await follow(page, `/equipment/${serial}`);
	try {
		await rename(id, `${serial}-old`);
		await rename(other, serial);
		await page.goBack();
		await expect
			.poll(() => page.locator('main form input[type="hidden"][name*="id"]').first().inputValue())
			.toBe(String(other));
		expect(await input.inputValue()).not.toBe("Typed 123");
	} finally {
		await rename(other, otherSerial);
		await rename(id, serial);
	}
});

test("opening a customer's edit form reads that customer again, not what other pages read", async () => {
	const { page } = app;
	const customer = `/customers/${await newest("code", "customer")}`;
	await app.go("/orders");
	await follow(page, customer);
	const read: string[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (pathname.includes("/_app/remote/")) read.push(pathname.split("/").at(-1)!);
	});
	await follow(page, `${customer}/edit`);
	await page.getByLabel("City", { exact: true }).waitFor();
	expect(read).toContain("getCustomer");
	expect(read).not.toContain("getOrders");
});
