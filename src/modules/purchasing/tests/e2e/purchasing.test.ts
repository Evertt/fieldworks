import { expect, test } from "vite-plus/test";

import { onPhone, organizations, useApp, value } from "#e2e/app.ts";

const app = useApp();
test("an unknown filter opens the inbox and an order can be placed and received", async () => {
	const { page } = app;
	page.setDefaultTimeout(15000);
	const number = await value<string>(
		"select number from purchase_order where organization_id=? and status='draft' limit 1",
		[organizations.north.id],
	);
	await app.go("/purchasing?status=constructor");
	await page.getByRole("link", { name: number, exact: true }).click();
	const dialog = page.getByRole("dialog");
	for (const name of ["Order", "Receive goods"]) {
		await page.getByRole("button", { name, exact: true }).click();
		const answer = await app.submit(dialog.getByRole("button", { name, exact: true }));
		expect(answer).not.toContain("issues");
	}
	await page.getByText("Received", { exact: true }).first().waitFor();
	expect(
		await value("select status from purchase_order where organization_id=? and number=?", [
			organizations.north.id,
			number,
		]),
	).toBe("received");
});

test("a supplier's card on a phone opens the supplier, not its mail address", async () => {
	const { page } = app;
	await onPhone(page, async () => {
		await app.go("/purchasing/suppliers?row=1");
		const card = page.locator("tr[data-row-id]").first();
		const name = (await card.locator('[data-column-id="name"] span').first().innerText()).trim();
		await card.locator('[data-column-id="orders"]').click();
		await page.getByRole("dialog").waitFor();
		expect(await page.getByRole("dialog").getByLabel("Name").inputValue()).toBe(name);
	});
});
