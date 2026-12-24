/**
 * The office's search in the header: opened with Ctrl+K, it finds an order and opens it, goes to a
 * section, offers what can be made, and works on a phone. What it finds, and for whom, is
 * `src/tests/unit/lib/search/search.spec.ts`'s.
 */
import { describe, expect, test } from "vite-plus/test";

import { onPhone, organizations, quiet, useApp, value } from "./app.ts";

const app = useApp();
const box = () => app.page.getByRole("dialog").getByRole("combobox", { name: "Search" });
const option = (name: string | RegExp) =>
	app.page.getByRole("dialog").getByRole("option", { name });

describe("the search, in North", () => {
	test("Ctrl+K finds an order by its last digits, and Enter opens it", async () => {
		const number = await value<string>(
			`select number from "order" where organization_id = ? order by id limit 1`,
			[organizations.north.id],
		);
		await app.go("/");
		await app.page.keyboard.press("Control+k");
		await box().fill(number.slice(-4));
		await option(new RegExp(number)).waitFor();
		await app.page.keyboard.press("Enter");
		await app.page.waitForURL((url) => url.pathname === `/orders/${number}`);
		await box().waitFor({ state: "detached" });
		await quiet(app.page);
		expect(await app.page.title()).toContain(number);
	});

	test("goes to a section, and offers what can be made", async () => {
		await app.go("/orders");
		await app.page.keyboard.press("Control+k");
		await option("New customer").waitFor();
		await box().fill("equip");
		await option("Equipment").click();
		await app.page.waitForURL((url) => url.pathname === "/equipment");
		await quiet(app.page);
		expect(await app.page.title()).toBe("Equipment");
	});

	test("more than it shows opens in the section's list, searched", async () => {
		await app.page.keyboard.press("Control+k");
		await box().fill("ORD-");
		await option("All results in Orders").click();
		await app.page.waitForURL((url) => url.pathname === "/orders" && url.search === "?q=ORD-");
		expect(await app.page.getByPlaceholder("Search orders…").inputValue()).toBe("ORD-");
	});

	test("says so when there's nothing, on a phone", async () => {
		await onPhone(app.page, async () => {
			await app.go("/");
			await app.page.getByRole("button", { name: "Search", exact: true }).click();
			await box().fill("no-such-thing-anywhere");
			await app.page.getByText("Nothing found for “no-such-thing-anywhere”.").waitFor();
			expect(await app.page.getByRole("dialog").getByRole("option").count()).toBe(0);
		});
	});
});
