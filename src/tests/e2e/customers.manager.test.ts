import { expect, test } from "vite-plus/test";

import { useApp, organizations, users, mobileViewport, value } from "#e2e/app.ts";

const app = useApp();
test("assign an account, filter it in the office and on a planner's phone", async () => {
	const { page } = app;
	page.setDefaultTimeout(15000);
	const org = organizations.north.id;
	const code = await value<string>(
		"select code from customer where organization_id=? order by id limit 1",
		[org],
	);
	const member = await value<string>(
		"select member.id from member join user on member.user_id=user.id where organization_id=? and user.email=?",
		[org, users.planner],
	);
	const edit = "/customers/" + code + "/edit";
	await app.go(edit);
	const picker = page.getByLabel("Account manager", { exact: true });
	const foreign = await value<string>("select id from member where organization_id=? limit 1", [
		organizations.south.id,
	]);
	await picker.evaluate(
		(el, id) => (el as HTMLSelectElement).add(new Option("Other", id)),
		foreign,
	);
	await picker.selectOption(foreign);
	const save = page.getByRole("button", { name: "Save customer" });
	expect(await app.submit(save)).toContain("issues");
	await picker.selectOption(member);
	await save.click();
	await page.waitForURL((url) => url.pathname === "/customers/" + code);
	await page.getByText("Pieter Jansen", { exact: true }).first().waitFor();
	await app.signIn(users.planner);
	await app.go("/customers");
	const mine = page.getByRole("checkbox", { name: "My customers" });
	await mine.click();
	await page.waitForURL((url) => url.searchParams.get("mine") === "yes");
	const count = await value<number>(
		"select count(*) from customer_manager where organization_id=? and member_id=?",
		[org, member],
	);
	expect(await app.rowCount()).toBe(count);
	await page.setViewportSize(mobileViewport);
	await app.go("/planner/customers");
	await mine.click();
	const links = page.locator('a[href^="/planner/customers/"]');
	expect(await links.count()).toBe(count);
	await page.locator('a[href="/planner/customers/' + code + '"]').click();
	await page.getByText("Account manager · Pieter Jansen").waitFor();
});
