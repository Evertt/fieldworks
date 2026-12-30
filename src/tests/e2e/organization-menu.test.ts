/**
 * Switching organization on a phone's screen: from the header menu of the planner's pages and the
 * engineer portal, and from the customer portal's More tab. (The office's sidebar has it too, which
 * `app.switchOrganization()` uses in every tenancy test.)
 */
import { expect, test } from "vite-plus/test";

import { mobileViewport, organizations, quiet, rows, useApp, users } from "#e2e/app.ts";
import { openFieldMenu } from "#e2e/portal-helpers.ts";

const app = useApp({ viewport: mobileViewport });
const { north, south } = organizations;

/** Makes a user a member of South too, with `role`: the last they joined, so they start in the other. */
const joinSouth = (email: string, role: string) =>
	rows(
		`insert into member (id, organization_id, user_id, role, created_at)
		select 'south-' || id, ?, id, ?, 4102444800000 from user where email = ?`,
		[south.id, role, email],
	);
const leaveSouth = () => rows(`delete from member where id like 'south-%'`);

test("a planner switches organization from the header menu", async () => {
	const { page } = app;
	await app.go("/planner");
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await page.getByRole("menuitem", { name: "Switch organization" }).click();
	expect(await page.getByRole("menuitem", { name: north.name }).isDisabled()).toBe(true);
	await page.getByRole("menuitem", { name: south.name }).click();
	await page.waitForURL((url) => url.pathname === "/");

	await app.go("/planner");
	await (await openFieldMenu(page)).getByText(south.name).first().waitFor();
});

test("another open tab follows to the organization switched to", async () => {
	const { page } = app;
	await app.signIn(users.admin);
	const other = await page.context().newPage();
	try {
		await other.goto(new URL("/planner", page.url()).href);
		await quiet(other);
		// Its own page, until it loads again.
		const reloaded = other.waitForEvent("load");
		await app.go("/planner");
		await page.getByRole("button", { name: "Menu", exact: true }).click();
		await page.getByRole("menuitem", { name: "Switch organization" }).click();
		await page.getByRole("menuitem", { name: south.name }).click();
		await page.waitForURL((url) => url.pathname === "/");
		await reloaded;
		await quiet(other);
		await (await openFieldMenu(other)).getByText(south.name).first().waitFor();
		expect(new URL(other.url()).pathname).toBe("/planner");
	} finally {
		await other.close();
	}
});

test("an engineer with one organization has nothing to switch, and one with two has", async () => {
	const { page } = app;
	await app.signIn(users.engineer);
	await app.go("/my");
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await page.getByRole("menuitem", { name: "Sign out" }).waitFor();
	expect(await page.getByRole("menuitem", { name: "Switch organization" }).count()).toBe(0);

	await joinSouth(users.engineer, "engineer");
	try {
		await app.go("/my");
		await page.getByRole("button", { name: "Menu", exact: true }).click();
		await page.getByRole("menuitem", { name: "Switch organization" }).click();
		await page.getByRole("menuitem", { name: south.name }).waitFor();
	} finally {
		await leaveSouth();
	}
});

test("a customer's contact switches from the More tab to where they plan", async () => {
	await joinSouth(users.northCustomer, "member");
	try {
		const { page } = app;
		await app.signIn(users.northCustomer);
		await app.go("/portal/more");
		await page.getByRole("button", { name: `Switch organization: ${north.name}` }).click();
		await page.getByRole("menuitem", { name: south.name }).click();
		await page.waitForURL((url) => url.pathname === "/");
		await app.go("/planner");
		await (await openFieldMenu(page)).getByText(south.name).first().waitFor();
		expect(app.path()).toBe("/planner");
	} finally {
		await leaveSouth();
	}
});
