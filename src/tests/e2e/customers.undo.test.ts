import { expect, test } from "vite-plus/test";

import { fixture, nextCode, organizations, useApp, users } from "./app.ts";

const app = useApp({ user: users.planner });

test("Undo puts the customer back in the list and opens it with its site from the toast", async () => {
	const { page } = app;
	const org = organizations.north.id;
	const code = await nextCode("customer", "code", org);
	const [{ id }] = await fixture<{ id: number }>(
		"insert into customer(organization_id,code,name,contact_name,email,phone,city,country,segment) select organization_id,?,'AAA Undo Depot',contact_name,email,phone,city,country,segment from customer where organization_id=? limit 1 returning id",
		[code, org],
	);
	try {
		await fixture(
			"insert into customer_site(organization_id,customer_id,name,city,country,access_notes) values(?,?,'Undo warehouse','Ede','NL','Ask for Jo')",
			[org, id],
		);
		const detail = `/customers/${code}`;
		const row = page.locator("tbody tr", { hasText: "AAA Undo Depot" });
		await app.go("/customers");
		await row.getByRole("link", { name: "AAA Undo Depot" }).click();
		await page.getByText("Undo warehouse", { exact: true }).first().waitFor();
		await page.getByRole("button", { name: "Delete", exact: true }).click();
		await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
		await page.waitForURL((url) => url.pathname === "/customers");
		const toast = page.locator("[data-sonner-toast]");
		const undo = toast.filter({ hasText: "AAA Undo Depot" }).getByRole("button", { name: "Undo" });
		await undo.waitFor();
		expect(await row.count()).toBe(0);
		await undo.click();
		await row.waitFor();
		await toast.getByRole("link", { name: `Open ${code}` }).click();
		await page.waitForURL((url) => url.pathname === detail);
		await page.getByText("Undo warehouse", { exact: true }).first().waitFor();
	} finally {
		await fixture("delete from customer where organization_id=? and id=?", [org, id]);
	}
});
