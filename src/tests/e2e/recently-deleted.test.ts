import { afterAll, expect, test } from "vite-plus/test";

import { fixture, hydrated, userNames, organizations, useApp, users, value } from "./app.ts";
import { tamperWithCommand } from "./remote-functions.ts";

const app = useApp();
const { north, south } = organizations;
const path = "/settings/deleted";
const taken = "Freezer controls";
const other = "Freezer panels";
const row = (name: string) =>
	app.page.locator('[data-slot="data-table"] tbody tr', { hasText: name });
const actions = (name: string) => app.page.getByRole("button", { name: `Actions for ${name}` });
const dialog = () => app.page.getByRole("alertdialog");

// A category without a checklist template would show as a gap in the checklists' own tests.
afterAll(() =>
	fixture("delete from equipment_category where organization_id=? and name in (?, ?)", [
		north.id,
		taken,
		other,
	]),
);

async function addCategory(name: string) {
	const { page } = app;
	await page.getByRole("button", { name: "Add category" }).click();
	const form = page.getByRole("dialog");
	await form.getByLabel("Name").fill(name);
	await app.submit(form.getByRole("button", { name: "Save category" }));
	await actions(name).waitFor();
}

async function deleteCategory(name: string) {
	await addCategory(name);
	await actions(name).click();
	await app.page.getByRole("menuitem", { name: "Delete" }).click();
	await app.submit(dialog().getByRole("button", { name: "Delete" }));
	await actions(name).waitFor({ state: "hidden" });
}

async function erase(name: string) {
	await actions(name).click();
	await app.page.getByRole("menuitem", { name: "Delete for good" }).click();
	expect(await dialog().innerText()).toContain(`Delete for good: ${name}`);
	expect(await dialog().innerText()).toContain(
		"This is final. Photos and documents will be deleted within two days. Other deleted records stay until their own 30 days are over.",
	);
	await app.submit(dialog().getByRole("button", { name: "Delete for good" }));
}

test("a manager restores a just-deleted order from Settings and finds it in Orders", async () => {
	const { page } = app;
	const number = await value<string>(
		// Not one shared with a partner company, which can't be deleted.
		`select number from "order" o where organization_id=? and status='quote'
		 and not exists (select 1 from partner_share where order_id = o.id) order by id desc limit 1`,
		[north.id],
	);
	await app.go(`/orders/${number}`);
	const watching = await app.anotherTab();
	try {
		await watching.goto(new URL(path, page.url()).href);
		await hydrated(watching);
		const openRow = watching.getByRole("button", { name: `Actions for ${number}` });
		expect(await openRow.count()).toBe(0);
		await page.getByRole("button", { name: "Delete", exact: true }).click();
		await page.waitForURL((url) => url.pathname === "/orders");
		await app.go("/settings");
		await page.getByRole("link", { name: "Recently deleted" }).click();
		await openRow.waitFor();
		await actions(number).click();
		await page.getByRole("menuitem", { name: "Restore" }).click();
		await page.getByRole("link", { name: `Open ${number}` }).click();
		await page.waitForURL((url) => url.pathname === `/orders/${number}`);
		await openRow.waitFor({ state: "hidden" });
	} finally {
		await watching.context().close();
	}
	await app.go(`/orders?q=${number}`);
	expect(await row(number).innerText()).toContain(number);
});

test("shows a refusal, then restores the other selected record", async () => {
	const { page } = app;
	await app.go("/settings/equipment-categories");
	await deleteCategory(taken);
	await addCategory(taken);
	await deleteCategory(other);
	await app.go(path);
	await actions(taken).waitFor();
	await actions(taken).click();
	await page.getByRole("menuitem", { name: "Restore" }).click();
	await app.toast(`${taken} can't be restored`);
	const check = (name: string) => row(name).getByRole("checkbox", { name: "Select row" }).click();
	const confirmTitle = async (title: string) => {
		await page.getByRole("button", { name: "Delete for good", exact: true }).click();
		expect(await dialog().innerText()).toContain(title);
		await dialog().getByRole("button", { name: "Cancel" }).click();
		await dialog().waitFor({ state: "hidden" });
	};
	await check(taken);
	await confirmTitle(`Delete for good: ${taken}`);
	await check(other);
	await confirmTitle("Delete 2 records for good?");
	await app.submit(page.getByRole("button", { name: "Restore", exact: true }));
	await app.toast("1 restored, 1 skipped");
	await row(other).waitFor({ state: "hidden" });
	expect(await row(taken).innerText()).toContain(userNames.admin);
});

test("South cannot see or permanently delete North's record by changing the confirmation request", async () => {
	const kept = () =>
		value<number>("select id from deletion where organization_id=? and subject_label=?", [
			north.id,
			taken,
		]);
	const id = await kept();
	await app.switchOrganization(south.name);
	await app.go("/settings/equipment-categories");
	await deleteCategory(other);
	await app.go(path);
	await row(other).waitFor();
	expect(await row(taken).count()).toBe(0);
	await tamperWithCommand(app.page, "eraseDeleted", () => ({ ids: [id] }));
	await erase(other);
	expect(await kept()).toBe(id);
	await row(other).waitFor();
	await erase(other);
	await row(other).waitFor({ state: "hidden" });
	await app.toast(`${other} deleted for good`);
});

test("a planner has no link and gets a 403", async () => {
	await app.page.context().clearCookies();
	await app.signIn(users.planner);
	await app.go("/settings");
	expect(await app.page.getByRole("link", { name: "Recently deleted" }).count()).toBe(0);
	const response = await app.expectingErrors(() => app.go(path));
	expect(response?.status()).toBe(403);
});
