import { afterEach, beforeEach, expect, test } from "vite-plus/test";

import { fixture, isRemote, organizations, useApp, users, value } from "./app.ts";

const { north } = organizations;
const app = useApp({ user: users.planner });
const portal = useApp({ user: users.engineer });

// Two scheduled orders with no material lines, only one reported by a customer.
const prefix = "ORD-2026-9876";
const ordinary = prefix + "1";
const reported = prefix + "2";
const reason = `${reported} can't be undone: the customer reported it and is told of changes`;

beforeEach(async () => {
	for (const number of [ordinary, reported]) {
		const [{ id }] = await fixture<{ id: number }>(
			`insert into "order"(organization_id,number,customer_id,type,status,priority,description)
			 select organization_id,?,id,'inspection','scheduled','normal','Undo test'
			 from customer where organization_id=? limit 1 returning id`,
			[number, north.id],
		);
		if (number === reported)
			await fixture(
				"insert into order_request(organization_id,order_id,reporter_name) values(?,?,'Reporter')",
				[north.id, id],
			);
	}
	await app.go(`/orders?q=${prefix}`);
	const list = await app.page.locator("body").innerText();
	expect(list).toContain(ordinary);
	expect(list).toContain(reported);
});

afterEach(async () => {
	await fixture('delete from "order" where organization_id=? and number in (?,?)', [
		north.id,
		ordinary,
		reported,
	]);
});

const row = (number: string) =>
	app.page.locator('[data-slot="data-table"] tbody tr', { hasText: number });
const cell = (number: string, label: string) =>
	row(number).getByRole("button", { name: `Change status of ${number}: ${label}` });
const toast = (text: string) => app.page.locator("[data-sonner-toast]").filter({ hasText: text });
async function undo(text: string) {
	await toast(text).getByRole("button", { name: "Undo" }).click();
	await app.toast("Undone");
}
async function bulk(action: string, field: string, choice: string) {
	for (const number of [ordinary, reported])
		await row(number).getByRole("checkbox", { name: "Select row" }).click();
	await app.page
		.getByRole("region", { name: "Actions on the selected rows" })
		.getByRole("button", { name: action })
		.click();
	const dialog = app.page.getByRole("alertdialog");
	await dialog.getByLabel(field).selectOption({ label: choice });
	await dialog.getByRole("button", { name: "Apply" }).click();
	await toast("2 updated").getByRole("button", { name: "Undo" }).waitFor();
}

test("Undo puts the status back in the cell and the list in another tab", async () => {
	const other = await app.anotherTab();
	try {
		// The server-rendered row can be visible before the tab is listening.
		await Promise.all([other.waitForResponse(/watchTenantChanges/), other.goto(app.page.url())]);
		const status = (label: string) =>
			other.getByRole("button", { name: `Change status of ${ordinary}: ${label}` });
		await status("Scheduled").waitFor();
		await cell(ordinary, "Scheduled").click();
		await app.page.getByRole("option", { name: "Cancelled" }).click();
		await cell(ordinary, "Cancelled").waitFor();
		await status("Cancelled").waitFor();
		await undo(`${ordinary} is now cancelled`);
		await cell(ordinary, "Scheduled").waitFor();
		await status("Scheduled").waitFor();
		expect(
			await value('select status from "order" where organization_id=? and number=?', [
				north.id,
				ordinary,
			]),
		).toBe("scheduled");
	} finally {
		await other.context().close();
	}
});

test("a delayed status answer names the reported order after its cell changes rows", async () => {
	const { page } = app;
	await Promise.all([
		page.waitForResponse(/watchTenantChanges/),
		app.go(`/orders?q=${prefix}&status=scheduled&sort=-number`),
	]);
	const first = page.locator('[data-slot="data-table"] tbody tr').first();
	expect(await first.innerText()).toContain(reported);
	const release = Promise.withResolvers<void>();
	await page.route(
		(url) => isRemote(url.href, "setOrderStatus"),
		async (route) => {
			const response = await route.fetch();
			await release.promise;
			await route.fulfill({ response });
		},
		{ times: 1 },
	);
	try {
		await cell(reported, "Scheduled").click();
		await page.getByRole("option", { name: "Cancelled" }).click();
		await expect.poll(() => row(reported).count()).toBe(0);
		expect(await first.innerText()).toContain(ordinary);
	} finally {
		release.resolve();
	}
	const confirmation = toast("is now");
	await confirmation.waitFor();
	expect(await confirmation.innerText()).toContain(`${reported} is now cancelled`);
	expect(await confirmation.innerText()).toContain(reason);
	expect(await confirmation.getByRole("button", { name: "Undo" }).count()).toBe(0);
});

test("a reported order's status toast gives the reason without Undo", async () => {
	await cell(reported, "Scheduled").click();
	await app.page.getByRole("option", { name: "Cancelled" }).click();
	await toast(reason).waitFor();
	expect(await toast(reason).getByRole("button", { name: "Undo" }).count()).toBe(0);
});

test("bulk status names the reported order and Undo leaves it changed", async () => {
	await bulk("Change status", "Status", "Cancelled");
	await toast(reason).getByText("Undo covers 1 of 2").waitFor();
	await cell(ordinary, "Cancelled").waitFor();
	await undo(reason);
	await cell(ordinary, "Scheduled").waitFor();
	await cell(reported, "Cancelled").waitFor();
	expect(
		await value('select status from "order" where organization_id=? and number=?', [
			north.id,
			reported,
		]),
	).toBe("cancelled");
});

test("the open engineer portal gains and loses both assigned orders without reloading", async () => {
	const name = await value<string>(
		"select e.name from engineer e join user u on e.user_id=u.id where e.organization_id=? and u.email=?",
		[north.id, users.engineer],
	);
	await portal.go("/my");
	await portal.page.evaluate(() => Object.assign(window, { portalMarker: true }));
	const cards = portal.page.locator(`a[data-order="${ordinary}"], a[data-order="${reported}"]`);
	expect(await cards.count()).toBe(0);
	await bulk("Assign engineer", "Engineer", name);
	for (const number of [ordinary, reported]) {
		await portal.page.locator(`a[data-order="${number}"]`).first().waitFor();
		await expect.poll(() => row(number).innerText()).toContain(name);
	}
	await undo("2 updated");
	await expect.poll(() => cards.count()).toBe(0);
	expect(await portal.page.evaluate(() => "portalMarker" in window)).toBe(true);
	for (const number of [ordinary, reported])
		await expect.poll(() => row(number).innerText()).not.toContain(name);
});
