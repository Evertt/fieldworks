import { expect, test } from "vite-plus/test";

import { organizations, useApp, users, value } from "./app.ts";

const app = useApp();
const dialog = () => app.page.getByRole("dialog");
const save = () => app.submit(dialog().getByRole("button", { name: "Save" }));
const add = () => app.page.getByRole("button", { name: "Add depot" });
const depotId = () =>
	value<number>("select id from depot where organization_id = ? and name = 'Workshop'", [
		organizations.north.id,
	]);

test("a manager confirms the entrance and checks a new pin when the depot moves", async () => {
	await app.go("/settings");
	await add().click();
	await dialog().getByLabel("Name", { exact: true }).fill("Workshop");
	await dialog().getByLabel("Street, house number and city").fill("Example 3, Ede");
	const find = dialog().getByRole("link", { name: "Find address in Google Maps" });
	expect(await find.getAttribute("href")).toContain("Example%203%2C%20Ede");
	await dialog()
		.getByLabel("Latitude")
		.evaluate((field) => {
			const clipboardData = new DataTransfer();
			clipboardData.setData("text/plain", "52.045, 5.669");
			field.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, clipboardData }));
		});
	expect(await dialog().getByLabel("Longitude").inputValue()).toBe("5.669");
	const pin = dialog().getByRole("link", { name: "Check pin in Google Maps" });
	expect(await pin.getAttribute("href")).toContain("52.045,5.669");
	await save();
	expect(await app.issues()).toContain("Confirm the location of the entrance.");
	await dialog().getByRole("checkbox").click();
	await save();
	await app.toast("Depot saved");
	await app.page.getByRole("button", { name: "Edit Workshop" }).click();
	expect(await dialog().getByRole("checkbox").isChecked()).toBe(false);
	await dialog().getByRole("checkbox").click();
	await dialog().getByLabel("Latitude").clear();
	await find.waitFor();
	expect(await pin.count()).toBe(0);
	await dialog().getByLabel("Latitude").fill("52.041");
	expect(await dialog().getByRole("checkbox").isChecked()).toBe(false);
	expect(await pin.getAttribute("href")).toContain("52.041,5.669");
	await dialog().getByRole("checkbox").click();
	await dialog().getByLabel("Street, house number and city").fill("Example 5, Ede");
	await save();
	expect(await app.issues()).toContain("Confirm the location of the entrance.");
	await dialog().getByRole("checkbox").click();
	await save();
	await dialog().waitFor({ state: "hidden" });
	expect(await value("select latitude from depot where id=?", [await depotId()])).toBe(52.041);
});

test("deleting and undoing restores the depot, which another organization cannot edit", async () => {
	const id = await depotId();
	const remove = app.page.getByRole("button", { name: "Delete Workshop" });
	await remove.click();
	await app.submit(app.page.getByRole("alertdialog").getByRole("button", { name: "Delete" }));
	await remove.waitFor({ state: "hidden" });
	await app.page
		.locator("[data-sonner-toast]")
		.filter({ hasText: "Depot deleted" })
		.getByRole("button", { name: "Undo" })
		.click();
	await remove.waitFor();

	await app.switchOrganization(organizations.south.name);
	await app.go("/settings");
	expect(await remove.count()).toBe(0);
	await add().click();
	await dialog().getByLabel("Name", { exact: true }).fill("Other office");
	await dialog().getByLabel("Street, house number and city").fill("Example 7, Utrecht");
	await dialog().getByLabel("Latitude").fill("52");
	await dialog().getByLabel("Longitude").fill("5");
	await dialog().getByRole("checkbox").click();
	await dialog()
		.locator('input[type="hidden"][name^="id/"], input[type="hidden"][name="id"]')
		.evaluate((input: HTMLInputElement, id) => {
			input.value = String(id);
		}, id);
	expect(await app.expectingErrors(save)).toContain('"status":404');
	expect(await depotId()).toBe(id);
});

test("a planner has no depot controls", async () => {
	await app.page.context().clearCookies();
	await app.signIn(users.planner);
	await app.go("/settings");
	expect(await add().count()).toBe(0);
});
