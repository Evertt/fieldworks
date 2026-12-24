import { expect, test } from "vite-plus/test";

import { organizations, rows, sentMail, useApp, userNames, users, value } from "#e2e/app.ts";
const app = useApp();
/** Another planner of North, at the same offer. */
const planner = useApp({ user: users.planner });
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
	const option = dialog.getByRole("checkbox");
	const shownTotal = async () => (await dialog.locator("strong").innerText()).split(" · ").at(-1)!;
	const base = await shownTotal();
	await option.check();
	const withExtra = await shownTotal();
	expect(withExtra).not.toBe(base);
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await dialog.waitFor({ state: "detached" });
	await card.getByRole("button", { name: "Sign and accept" }).click();
	expect(await option.isChecked()).toBe(false);
	expect(await shownTotal()).toBe(base);
	await option.check();
	const confirmed = await shownTotal();
	expect(confirmed).toBe(withExtra);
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
	expect(await card.locator("dt + dd.font-semibold").innerText()).toBe(confirmed);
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

test("an open confirmation doesn't send the price a colleague changed meanwhile", async () => {
	const { page } = app;
	await app.signIn(users.admin);
	const [draft] = await rows<{ id: number; number: string; email: string }>(
		`select q.id, q.number, c.email from quotation q join customer c on c.id = q.customer_id
		 where q.organization_id = ? and q.state = 'draft' order by q.id limit 1`,
		[organizations.north.id],
	);
	const state = () => value<string>("select state from quotation where id = ?", [draft.id]);
	const mails = sentMail(draft.email).length;
	const offer = page.locator("[data-offer]");
	const send = offer.getByRole("button", { name: "Send quotation" });
	const confirmation = page.getByRole("alertdialog");
	const confirm = confirmation.getByRole("button", { name: "Send quotation" });
	await app.go(`/quotations/${draft.number}`);
	await send.click();
	await confirm.waitFor();

	await planner.go(`/quotations/${draft.number}`);
	await planner.page
		.locator("[data-offer]")
		.getByRole("button", { name: "Edit", exact: true })
		.click();
	const form = planner.page.getByRole("dialog");
	await form.getByLabel("Unit price (€)").first().fill("4321");
	expect(
		await planner.submit(form.getByRole("button", { name: "Save", exact: true })),
	).not.toContain("issues");

	// The page behind the confirmation shows the new price, but that isn't what was confirmed.
	await expect.poll(() => offer.innerText()).toContain("4,321.00");
	await app.submit(confirm);
	await expect
		.poll(() => confirmation.getByRole("alert").innerText())
		.toContain(`Changed by ${userNames.planner} since you opened this: lines`);
	expect(await state()).toBe("draft");
	expect(sentMail(draft.email)).toHaveLength(mails);

	// Asked again, about the offer as it is now.
	await confirmation.getByRole("button", { name: "Cancel" }).click();
	await confirmation.waitFor({ state: "detached" });
	await send.click();
	await app.submit(confirm);
	await offer.getByText("Sent", { exact: true }).waitFor();
	expect(await state()).toBe("sent");
	expect(sentMail(draft.email)).toHaveLength(mails + 1);
});
