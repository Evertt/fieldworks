/** A data table's rows as cards, on a phone (`cards.css`); on a real list, see `orders.list.test.ts`. */
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { tableDensity } from "#lib/components/data-table/density.svelte.ts";

import { visit } from "./fake-navigation.svelte.ts";
import Harness, { type Item } from "./table.test-harness.svelte";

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

/** The links followed (and stopped, so the test page stays put). */
const opened: string[] = [];

function followLink(event: MouseEvent) {
	const link = (event.target as Element).closest("a");
	if (!link) return;
	event.preventDefault();
	opened.push(link.getAttribute("href") ?? "");
}

beforeEach(async () => {
	visit("/items");
	opened.length = 0;
	window.addEventListener("click", followLink, { capture: true });
	await page.viewport(360, 640);
});

afterEach(() => {
	window.removeEventListener("click", followLink, { capture: true });
	tableDensity.current = "comfortable";
	delete document.documentElement.dataset.tableDensity;
});

const items: Item[] = [1, 2, 3].map((id) => ({
	id,
	name: `Item-with-a-number-too-long-for-a-line-of-its-card-${id}`,
	status: "open",
	amount: 1_234_567_890_00,
	quantity: 1,
	dueOn: null,
}));

const cards = () => [...document.querySelectorAll<HTMLTableRowElement>("tbody tr")];
const cell = (row: HTMLTableRowElement, column: string) =>
	row.querySelector<HTMLElement>(`[data-column-id="${column}"]`)!;

describe("on a phone", () => {
	test("a card shows its title and values in full, each in its own place", async () => {
		render(Harness, { items, links: true });
		await expect.element(page.getByRole("table")).toBeVisible();
		const [card] = cards();
		expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
		for (const column of ["name", "amount"]) {
			for (const element of cell(card, column).querySelectorAll("*")) {
				expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth || Infinity);
			}
		}
		expect(cell(card, "name").getBoundingClientRect().right).toBeLessThanOrEqual(
			cell(card, "actions").getBoundingClientRect().left + 1,
		);
	});

	test("a value there isn't leaves no gap, but keeps its place under its header", async () => {
		render(Harness, { items });
		await expect.element(page.getByRole("table")).toBeVisible();
		const [card] = cards();
		expect(cell(card, "dueOn").offsetHeight).toBeLessThanOrEqual(1);
		const first = page.getByRole("row").nth(1);
		expect(first.getByRole("cell").elements()).toHaveLength(
			document.querySelectorAll("thead th").length,
		);
	});

	test("compact cards are lower", async () => {
		render(Harness, { items });
		await expect.element(page.getByRole("table")).toBeVisible();
		const comfortable = cards()[0].offsetHeight;
		tableDensity.current = "compact";
		expect(cards()[0].offsetHeight).toBeLessThan(comfortable);
	});

	test("a tap opens the card, or selects it while others are selected", async () => {
		render(Harness, { items, links: true });
		await expect.element(page.getByRole("table")).toBeVisible();
		cell(cards()[1], "amount").click();
		expect(opened).toEqual(["/items/2"]);

		await page.getByRole("checkbox", { name: "Select row" }).first().click();
		cell(cards()[1], "amount").click();
		await expect.poll(() => cards()[1].dataset.state).toBe("selected");
		expect(opened).toEqual(["/items/2"]);
	});

	test("a tap on a row that opens nothing does nothing, whatever else it links to", async () => {
		render(Harness, { items });
		await expect.element(page.getByRole("table")).toBeVisible();
		const mail = Object.assign(document.createElement("a"), { href: "mailto:a@b.example" });
		cell(cards()[0], "name").append(mail);
		cell(cards()[0], "amount").click();
		expect(opened).toEqual([]);
	});
});

test("on a wider screen a click on a row opens nothing", async () => {
	await page.viewport(800, 600);
	render(Harness, { items, links: true });
	await expect.element(page.getByRole("table")).toBeVisible();
	cell(cards()[0], "amount").click();
	expect(opened).toEqual([]);
});
