import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { lastSearch, visit } from "./fake-navigation.svelte.ts";
import Harness from "./table.test-harness.svelte";
import { items } from "./table.test-support.ts";

// The table keeps its state in the URL: a fake one, which `goto` changes.
vi.mock("$app/state", () => import("./fake-navigation.svelte.ts"));
vi.mock("$app/navigation", async () => ({
	goto: (await import("./fake-navigation.svelte.ts")).goto,
}));
// The toolbar's saved views (see `saved-views.svelte.spec.ts`): none.
vi.mock("#lib/components/data-table/views.remote.ts", () => import("./fake-views.svelte.ts"));
vi.mock(
	"#lib/components/data-table/table-memory.remote.ts",
	() => import("./fake-table-memory.ts"),
);

beforeEach(() => page.viewport(414, 896));
beforeEach(() => visit("/items"));

const sheet = page.getByRole("dialog");
const button = (name: string | RegExp) => sheet.getByRole("button", { name, exact: true });

test("on a phone the filters are in a sheet, which says how many rows are left", async () => {
	render(Harness, { items });
	await page.getByRole("button", { name: "Filter", exact: true }).click();
	const row = sheet.getByRole("button", { name: /^Status/ });
	await row.click();
	await sheet.getByRole("option", { name: /^Open/ }).click();
	await expect.poll(lastSearch).toBe("?status=open");
	const open = items.filter((item) => item.status === "open").length;
	await expect.element(button(new RegExp(`^Show ${open} results?$`))).toBeVisible();

	// Back at the list the filter says what's chosen, and has the focus again.
	await button("Back to all filters").click();
	await expect.element(row).toHaveTextContent("Status Open");
	await expect.element(row).toHaveFocus();

	await button("Clear filters").click();
	await expect.poll(lastSearch).toBe("");
	await button(/^Show/).click();
	await expect.element(sheet).not.toBeInTheDocument();
});

test("and the filter button says how many are on", async () => {
	visit("/items?status=open");
	render(Harness, { items });
	await expect.element(page.getByRole("button", { name: "Filter (1 on)" })).toBeVisible();
});

test("the sorting is in the view's sheet, and a second tap turns it around", async () => {
	render(Harness, { items });
	await page.getByRole("button", { name: "View", exact: true }).click();
	const amount = sheet.getByRole("button", { name: /^Amount/ });
	await amount.click();
	await expect.poll(lastSearch).toBe("?sort=amount");
	await expect.element(amount).toHaveAttribute("aria-pressed", "true");
	await amount.click();
	await expect.poll(lastSearch).toBe("?sort=-amount");
});
