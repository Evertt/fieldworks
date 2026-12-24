import { expect, test } from "vite-plus/test";

import { useApp, users, value, organizations } from "#e2e/app.ts";

const app = useApp();
const button = (name: string) => app.page.getByRole("button", { name, exact: true });
const card = () => app.page.locator("[data-partners]");
const orderNumber = (key: string) =>
	value<string>(
		`select o.number from partner_share s join "order" o on s.order_id=o.id where s.key=? and s.incoming=0`,
		[key],
	);

test("North sends an order and sees SHLTR accept it", async () => {
	const number = await orderNumber("demo-withdrawn");
	await app.go("/orders/" + number);
	await button("Send to partner").click();
	const dialog = app.page.getByRole("dialog");
	await dialog.locator("select").selectOption({ label: "SHLTR" });
	await dialog.getByLabel("Message (optional)").fill("Ask for Noor");
	await app.submit(dialog.getByRole("button", { name: "Send to partner" }));
	await card().getByText("Ask for Noor").waitFor();
	const copy = await value<string>(
		"select number from partner_share where message=? and incoming=0",
		["Ask for Noor"],
	);
	expect(copy).toBeTruthy();
	await app.signIn(users.shltrPlanner);
	await app.go("/orders/" + copy);
	await card().getByText("Ask for Noor").waitFor();
	await button("Accept").click();
	await app.submit(dialog.getByRole("button", { name: "Accept", exact: true }));
	await card().getByText("Accepted", { exact: true }).waitFor();
	await app.signIn(users.admin);
	await app.go("/orders/" + number);
	await card().getByText("Accepted", { exact: true }).waitFor();
	expect(await card().innerText()).toContain(copy);
});

test("only North can open its returned photo and South cannot forge a decision", async () => {
	app.page.setDefaultTimeout(7500);
	const number = await orderNumber("demo-completed");
	await app.go("/orders/" + number);
	const photo = card().getByRole("img", { name: "Work photo 1" });
	await photo.waitFor();
	const url = new URL((await photo.getAttribute("src"))!, app.page.url()).href;
	expect((await app.page.request.get(url)).status()).toBe(200);
	await app.switchOrganization(organizations.south.name);
	expect((await app.page.request.get(url)).status()).toBe(404);
	expect((await app.expectingErrors(() => app.go("/orders/" + number)))?.status()).toBe(404);
	await app.go("/partners/settings");
	await button("Accept").click({ timeout: 5000 });
	const dialog = app.page.getByRole("alertdialog");
	const foreign = await value<number>(
		"select id from partnership where organization_id='org-north' and state='active'",
	);
	await dialog.waitFor({ timeout: 5000 });
	await dialog.locator('input[type="hidden"][name^="id"]').evaluate((el, id) => {
		(el as HTMLInputElement).value = String(id);
	}, foreign);
	const answer = await app.expectingErrors(() =>
		app.submit(dialog.getByRole("button", { name: "Accept", exact: true })),
	);
	expect(answer).toContain("404");
	expect(await value("select state from partnership where id=?", [foreign])).toBe("active");
});
