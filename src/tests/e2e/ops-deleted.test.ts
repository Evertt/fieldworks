/**
 * Customer service's "Recently deleted" (`/ops/deleted`): a developer picks an organization they're
 * no member of and restores its record with a reason, which its manager reads in the log. Who may
 * and what's refused is `src/tests/unit/routes/(ops)/ops/deleted/deleted.spec.ts`'s.
 */
import { afterAll, expect, test } from "vite-plus/test";

import { fixture, organizations, useApp, users } from "./app.ts";
import { developerEmail } from "./global-setup.ts";

const app = useApp();
const category = "Ops freezers";
const actions = () => app.page.getByRole("button", { name: `Actions for ${category}` });

// A category without a checklist template would show as a gap in the checklists' own tests.
afterAll(() =>
	fixture("delete from equipment_category where organization_id=? and name=?", [
		organizations.north.id,
		category,
	]),
);

test("a manager deletes a category", async () => {
	const { page } = app;
	await app.go("/settings/equipment-categories");
	await page.getByRole("button", { name: "Add category" }).click();
	const form = page.getByRole("dialog");
	await form.getByLabel("Name").fill(category);
	await app.submit(form.getByRole("button", { name: "Save category" }));
	await actions().click();
	await page.getByRole("menuitem", { name: "Delete" }).click();
	await app.submit(page.getByRole("alertdialog").getByRole("button", { name: "Delete" }));
	await actions().waitFor({ state: "hidden" });
	expect(await actions().count()).toBe(0);
});

test("a developer finds the organization and restores the category with a reason", async () => {
	const { page } = app;
	await page.context().clearCookies();
	await app.signIn(developerEmail);
	await app.go("/ops/bug-reports");
	await page.getByRole("link", { name: "Recently deleted" }).click();
	await page.getByPlaceholder("Search organizations").fill("noord");
	await page.getByRole("option", { name: organizations.north.name }).click();
	await page.waitForURL((url) => url.pathname === `/ops/deleted/${organizations.north.id}`);
	await page.getByRole("heading", { name: organizations.north.name }).waitFor();
	expect(await page.getByText("north", { exact: true }).isVisible()).toBe(true);
	expect(await page.getByRole("button", { name: "Saved views" }).count()).toBe(0);

	await actions().click();
	await page.getByRole("menuitem", { name: "Restore" }).click();
	const dialog = page.getByRole("alertdialog");
	const restore = dialog.getByRole("button", { name: "Restore" });
	expect(await restore.isDisabled()).toBe(true);
	await dialog.getByLabel("Reason").fill("Asked by phone");
	await app.submit(restore);
	await app.toast(`${category} restored`);
	await actions().waitFor({ state: "hidden" });
	expect(await page.getByRole("link", { name: `Open ${category}` }).count()).toBe(0);
});

test("its manager reads who restored it and why", async () => {
	const { page } = app;
	await page.context().clearCookies();
	await app.signIn(users.admin);
	await app.go("/activity");
	const entry = page
		.getByRole("list", { name: "Activity log", exact: true })
		.getByRole("listitem")
		.filter({ hasText: "Customer service: Asked by phone" });
	expect(await entry.innerText()).toContain("Marloes Hendriks");
	expect(await entry.innerText()).toContain(category);
	const response = await app.expectingErrors(() => app.go("/ops/deleted"));
	expect(response?.status()).toBe(404);
});
