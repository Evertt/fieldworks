import { expect, test } from "vite-plus/test";

import { useApp, users } from "#e2e/app.ts";

const app = useApp({ user: users.shltrOwner });

test("a manager confirms deleting a shop category and Undo returns it to settings", async () => {
	const { page } = app;
	await app.go("/parts-shop/settings");
	await page.getByLabel("New category").fill("Spare lamps");
	await page.getByRole("button", { name: "Add", exact: true }).click();
	const row = page.locator('[data-shop-category="Spare lamps"]');
	await row.getByRole("button", { name: "Delete" }).click();
	await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
	await row.waitFor({ state: "detached" });
	const products = await app.anotherTab();
	try {
		await products.goto(new URL("/parts-shop/products", page.url()).href);
		await products.locator("[data-shop-material] button").first().click();
		const categories = products.getByRole("dialog").getByLabel("Category");
		await categories.waitFor();
		expect(await categories.innerText()).not.toContain("Spare lamps");
		await page
			.locator("[data-sonner-toast]")
			.filter({ hasText: "Category deleted" })
			.getByRole("button", { name: "Undo" })
			.click();
		expect(await row.getByRole("textbox").inputValue()).toBe("Spare lamps");
		await expect.poll(() => categories.innerText()).toContain("Spare lamps");
	} finally {
		await products.context().close();
	}
});
