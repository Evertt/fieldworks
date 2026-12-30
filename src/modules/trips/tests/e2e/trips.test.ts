import { expect, test } from "vite-plus/test";

import { fitsWidth, mobileViewport, useApp, users, rows, value, organizations } from "#e2e/app.ts";

const app = useApp({ user: users.admin, viewport: mobileViewport });
test("the office invites a crew and an engineer joins on a phone", async () => {
	const { page } = app;
	page.setDefaultTimeout(15000);
	const org = organizations.north.id;
	const depot = await value<number>(
		"insert into depot(organization_id,name,address,latitude,longitude) values(?,'Crew base','Example 1',52,5) returning id",
		[org],
	);
	const job = await value<number>(
		`insert into "order"(organization_id,customer_id,number,type,status,priority,description,scheduled_for) select organization_id,id,'TRIP-E2E','repair','quote','normal','Visit',unixepoch('2033-07-14 08:00') from customer where organization_id=? limit 1 returning id`,
		[org],
	);
	const dialog = page.getByRole("dialog");
	const submit = async (name: string) =>
		expect(
			await app.submit(
				(name === "Save" ? dialog : page.getByRole("alertdialog")).getByRole("button", {
					name,
					exact: true,
				}),
			),
		).not.toContain("issues");
	await app.go("/trips");
	await page.getByRole("button", { name: "New trip" }).click();
	await dialog.getByLabel("Description").fill("Crew test");
	await dialog.getByLabel("Stop 1").selectOption(String(job));
	await dialog.getByText("Set a different departure or arrival").click();
	await dialog.getByLabel("Departure depot").selectOption(String(depot));
	await dialog.getByLabel("Arrival depot").selectOption(String(depot));
	await dialog.getByLabel("Departure point").waitFor({ state: "hidden" });
	await submit("Save");
	await page.getByText("Crew test", { exact: true }).waitFor();
	const id = await value<number>(
		"select id from trip where description='Crew test' and organization_id=?",
		[org],
	);
	const card = page.locator('[data-trip="' + id + '"]');
	expect(await card.innerText()).toMatch(/Crew base[\s\S]*Crew base/);
	await app.signIn(users.engineer);
	await app.go("/my");
	await page.getByRole("link", { name: "Trips", exact: true }).click();
	await card.getByRole("button", { name: "I’m available" }).click();
	await submit("I’m available");
	await card.getByText("Withdraw availability").waitFor();
	expect(await card.getByText(/TRIP-E2E/).count()).toBe(0);
	await app.signIn(users.admin);
	await app.go("/trips");
	await card.getByRole("button", { name: "Assign", exact: true }).click();
	await submit("Assign");
	await card.getByText("On the crew").waitFor();
	await app.signIn(users.engineer);
	await app.go("/trips/my");
	await card.getByRole("link", { name: /TRIP-E2E/ }).waitFor();
	expect(await fitsWidth(page)).toBe(true);
	await app.signIn(users.shltrPlanner);
	await app.go("/trips");
	expect(await card.count()).toBe(0);
	await page.getByRole("button", { name: "Close sign-ups", exact: true }).first().click();
	const alert = page.getByRole("alertdialog");
	await alert.locator('input[type="hidden"][name^="id"]').evaluate((el, id) => {
		(el as HTMLInputElement).value = String(id);
	}, id);
	expect(
		await app.expectingErrors(() =>
			app.submit(alert.getByRole("button", { name: "Close sign-ups", exact: true })),
		),
	).toContain("404");
	expect(await value("select closed from trip where id=?", [id])).toBe(0);
	expect(await rows("select id from trip_offer where trip_id=? and accepted=1", [id])).toHaveLength(
		1,
	);
});
