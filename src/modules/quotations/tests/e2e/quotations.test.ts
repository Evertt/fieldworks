import { expect, test } from "vite-plus/test";

import { useApp, users, value, organizations } from "#e2e/app.ts";
const app = useApp();
test("the office sends a new offer and the customer signs it with an extra", async () => {
	const { page } = app;
	page.setDefaultTimeout(15000);
	const dialog = page.getByRole("dialog");
	const button = (name: string) => page.getByRole("button", { name, exact: true });
	const customer = await value<number>("select min(id) from customer where organization_id=?", [
		organizations.north.id,
	]);
	await app.go("/quotations");
	await button("New quotation").click();
	await dialog.locator("select").first().selectOption(String(customer));
	await dialog.getByLabel("Work proposed").fill("Extra site inspection");
	await dialog.getByLabel("Description", { exact: true }).fill("Survey");
	await button("Add line").click();
	await dialog.getByLabel("Description", { exact: true }).last().fill("Roof inspection");
	await dialog.getByRole("checkbox").last().click();
	expect(await app.submit(dialog.getByRole("button", { name: "Save", exact: true }))).not.toContain(
		"issues",
	);
	await page.getByText("Extra site inspection", { exact: true }).waitFor();
	const number = await value<string>(
		"select number from quotation where organization_id=? and title=?",
		[organizations.north.id, "Extra site inspection"],
	);
	await app.go("/quotations?state=draft");
	await page.getByRole("link", { name: number, exact: true }).click();
	const card = page.locator("[data-offer]").filter({ hasText: "Extra site inspection" });
	await card.getByRole("button", { name: "Send quotation" }).click();
	await app.submit(page.getByRole("alertdialog").getByRole("button", { name: "Send quotation" }));
	await card.getByText("Sent", { exact: true }).waitFor();
	await app.signIn(users.northCustomer);
	await app.go("/quotations/portal");
	await card.getByRole("button", { name: "Sign and accept" }).click();
	await dialog.getByRole("checkbox").check();
	await dialog.getByLabel("Full name").fill("Robin");
	const canvas = dialog.locator("canvas");
	await canvas.scrollIntoViewIfNeeded();
	const box = (await canvas.boundingBox())!;
	await page.mouse.move(box.x + 20, box.y + 30);
	await page.mouse.down();
	await page.mouse.move(box.x + 110, box.y + 60, { steps: 10 });
	await page.mouse.up();
	expect(await app.submit(dialog.getByRole("button", { name: "Sign and accept" }))).not.toContain(
		"issues",
	);
	// On the offer's own page now, signed; the mailed link's hash leads there too.
	await page.waitForURL(/\/quotations\/portal\/\d+$/);
	await card.getByText("Accepted", { exact: true }).waitFor();
	const id = new URL(page.url()).pathname.split("/").at(-1);
	await app.go("/quotations/portal");
	await page.locator("[data-earlier-offers]").getByText("Extra site inspection").waitFor();
	expect(await card.count()).toBe(0);
	await app.go("/quotations/portal/" + id);
	await app.go("/quotations/portal#offer-" + id);
	await page.waitForURL("**/quotations/portal/" + id);
	await card.getByText("Accepted", { exact: true }).waitFor();
	expect(
		await value('select count(*) from "order" where organization_id=? and description like ?', [
			organizations.north.id,
			"Extra site inspection%Roof inspection",
		]),
	).toBe(1);
});

test("another office cannot see the offer or send a draft by swapping its id", async () => {
	const { page } = app;
	await app.signIn(users.shltrPlanner);
	await app.go("/quotations");
	await page.getByRole("link", { name: /^Q-.*00002$/ }).click();
	const send = page.getByRole("button", { name: "Send quotation", exact: true });
	await send.click();
	expect(await page.getByText("Extra site inspection", { exact: true }).count()).toBe(0);
	const draft = await value<number>(
		"select id from quotation where organization_id=? and state='draft'",
		[organizations.north.id],
	);
	const dialog = page.getByRole("alertdialog");
	await dialog.locator('input[type="hidden"][name^="id"]').evaluate((el, id) => {
		(el as HTMLInputElement).value = String(id);
	}, draft);
	const response = await app.expectingErrors(() =>
		app.submit(dialog.getByRole("button", { name: "Send quotation" })),
	);
	expect(response).toContain("404");
	expect(await value("select state from quotation where id=?", [draft])).toBe("draft");
});
