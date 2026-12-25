import { expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import Harness from "./first-few.test-harness.svelte";

const items = () => page.getByRole("listitem").elements().length;

test("shows the first few of a long list, all of it when asked, and fewer again", async () => {
	render(Harness, { count: 12 });
	expect(items()).toBe(5);

	const all = page.getByRole("button", { name: "Show all 12: Doors" });
	await expect.element(all).toHaveAttribute("aria-expanded", "false");
	await all.click();
	await expect.poll(items).toBe(12);

	await page.getByRole("button", { name: "Show fewer: Doors" }).click();
	await expect.poll(items).toBe(5);
});

test("shows a list hardly longer than the limit whole, without a button", async () => {
	render(Harness, { count: 5, limit: 3 });
	expect(items()).toBe(5);
	expect(page.getByRole("button").elements()).toHaveLength(0);
});

test("prints all of it, and folds it again after", async () => {
	render(Harness, { count: 12 });
	window.dispatchEvent(new Event("beforeprint"));
	expect(items()).toBe(12);
	window.dispatchEvent(new Event("afterprint"));
	await expect.poll(items).toBe(5);
});

test("shows all of a list that grew, so what was added is in sight", async () => {
	const { rerender } = await render(Harness, { count: 12 });
	expect(items()).toBe(5);
	await rerender({ count: 13 });
	await expect.poll(items).toBe(13);
});
