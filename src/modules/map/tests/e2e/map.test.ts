import { expect, test } from "vite-plus/test";

import { fitsWidth, mobileViewport, organizations, useApp, users, value } from "#e2e/app.ts";

const app = useApp({ user: users.admin });
const day = "2033-07-14";

test("the office puts a visit's site on the map", async () => {
	const { page } = app;
	page.setDefaultTimeout(10_000);
	const org = organizations.north.id;
	// Of a customer with one site, where a visit without a unit goes.
	const site = await value<number>(
		"select min(id) from customer_site where organization_id = ? group by customer_id having count(*) = 1 limit 1",
		[org],
	);
	await value(
		"update customer_site set latitude = null, longitude = null where id = ? returning id",
		[site],
	);
	await value(
		`insert into "order"(organization_id, customer_id, number, type, status, priority, description, scheduled_for)
		select organization_id, customer_id, 'MAP-E2E', 'repair', 'quote', 'normal', 'Visit', unixepoch('${day} 08:00')
		from customer_site where id = ? returning id`,
		[site],
	);
	await app.go(`/map?day=${day}`);
	await page.locator('[data-map="ready"]').waitFor();
	await page.getByText("1 visit isn't on the map yet.").waitFor();
	expect(await page.locator("[data-pin]").count()).toBe(0);
	await page.getByRole("button", { name: "Put MAP-E2E on the map" }).click();
	// Not before the map is close enough to point at something.
	const here = page.getByRole("button", { name: "It's here" });
	expect(await here.isDisabled()).toBe(true);
	const canvas = page.locator(".maplibregl-canvas");
	await canvas.focus();
	const enabled = () => here.isEnabled();
	for (let i = 0; i < 12 && !(await enabled()); i++) {
		await page.getByRole("button", { name: "Zoom in" }).click();
		await page.waitForTimeout(400);
	}
	expect(await enabled()).toBe(true);
	await here.click();
	await page.locator("[data-pin]").waitFor();
	expect(await page.getByText("isn't on the map yet").count()).toBe(0);
	const latitude = () => value<number>("select latitude from customer_site where id = ?", [site]);
	const first = await latitude();
	expect(first).toBeGreaterThan(50);

	// Moved up the map: further north.
	await page.locator("[data-pin]").click();
	await page.getByRole("button", { name: "Move the pin of MAP-E2E" }).click();
	expect(await here.isDisabled()).toBe(true);
	await canvas.focus();
	await page.keyboard.press("ArrowUp");
	await expect.poll(enabled).toBe(true);
	await here.click();
	await page.locator("[data-pin]").waitFor();
	expect(await latitude()).toBeGreaterThan(first);

	await page.locator("[data-pin]").click();
	await page.getByRole("button", { name: "Move the pin of MAP-E2E" }).waitFor();
	await page.getByRole("link", { name: "Next day" }).click();
	await page.getByText("No visits this day").waitFor();

	const size = page.viewportSize()!;
	await page.setViewportSize(mobileViewport);
	await app.go(`/map?day=${day}`);
	await page.locator("[data-pin]").waitFor();
	expect(await fitsWidth(page)).toBe(true);
	await page.setViewportSize(size);
});

test("another organization doesn't see it, and one without the module has no map", async () => {
	const { page } = app;
	page.setDefaultTimeout(10_000);
	await app.signIn(users.shltrPlanner);
	await app.go(`/map?day=${day}`);
	await page.getByText("No visits this day").waitFor();
	await app.signIn(users.admin);
	await app.switchOrganization(organizations.south.name);
	expect(await page.getByRole("link", { name: "Map", exact: true }).count()).toBe(0);
	expect((await app.go("/map"))?.status()).toBe(404);
});

test("an engineer shares where they are, and stops", async () => {
	const { page } = app;
	page.setDefaultTimeout(10_000);
	await page.context().grantPermissions(["geolocation"]);
	await page.context().setGeolocation({ latitude: 52.2, longitude: 5.9 });
	await app.signIn(users.engineer);
	await app.go("/my");
	await page.getByRole("button", { name: "Share my location" }).click();
	await page.getByText(/Location shared/).waitFor();
	const position = () =>
		value(
			"select latitude from engineer_position p join engineer e on e.id = p.engineer_id join user u on u.id = e.user_id where u.email = ? and e.organization_id = ?",
			[users.engineer, organizations.north.id],
		);
	expect(await position()).toBe(52.2);
	await page.getByRole("button", { name: "Stop sharing" }).click();
	await page.getByText("You're not sharing your location.").waitFor();
	expect(await position()).toBeNull();
});
