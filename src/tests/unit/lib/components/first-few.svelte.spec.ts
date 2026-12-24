import { expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import Harness from "./first-few.test-harness.svelte";

const items = () => page.getByRole("listitem").elements().length;

test("shows the first few of a long list, all of it when asked, and fewer again", async () => {
	render(Harness, { count: 12 });
	expect(items()).toBe(5);

	const all = page.getByRole("button", { name: "Show all 12" });
	await expect.element(all).toHaveAttribute("aria-expanded", "false");
	await all.click();
	await expect.poll(items).toBe(12);

	await page.getByRole("button", { name: "Show fewer" }).click();
	await expect.poll(items).toBe(5);
});

test("shows a list hardly longer than the limit whole, without a button", async () => {
	render(Harness, { count: 5, limit: 3 });
	expect(items()).toBe(5);
	expect(page.getByRole("button").elements()).toHaveLength(0);
});
