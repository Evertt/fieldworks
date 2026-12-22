import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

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

/** The links followed (and stopped, so the test page stays put), oldest first. */
const opened: string[] = [];

function followLink(event: MouseEvent) {
	const link = (event.target as Element).closest("a");
	if (!link) return;
	event.preventDefault();
	opened.push(link.getAttribute("href") ?? "");
}

beforeEach(() => {
	visit("/items");
	opened.length = 0;
	window.addEventListener("click", followLink, { capture: true });
});

afterEach(() => window.removeEventListener("click", followLink, { capture: true }));

// Seven items, named in their sort order.
const items: Item[] = ["A", "B", "C", "D", "E", "F", "G"].map((letter, index) => ({
	id: index + 1,
	name: `${letter} item`,
	status: "open",
	amount: 100,
	quantity: 1,
	dueOn: null,
}));

const bodyRows = () => [...document.querySelectorAll<HTMLTableRowElement>("tbody tr")];

/** The name in the focused row, if a row has focus. */
const focusedRow = () => {
	const focused = document.activeElement;
	return focused instanceof HTMLTableRowElement ? focused.cells[1]?.textContent?.trim() : undefined;
};

/** Renders the table and focuses its first row, as tabbing to it would. */
async function renderFocused(props: { links?: boolean } = {}) {
	render(Harness, { items, ...props });
	await expect.element(page.getByRole("table")).toBeVisible();
	bodyRows()[0]!.focus();
	expect(focusedRow()).toBe("A item");
}

describe("keyboard navigation", () => {
	test("one row is in the tab order: the first, then the last one focused", async () => {
		render(Harness, { items });
		await expect.element(page.getByRole("table")).toBeVisible();
		expect(bodyRows().map((row) => row.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1]);

		await page.getByRole("checkbox", { name: "Select row" }).nth(2).click();
		expect(bodyRows().map((row) => row.tabIndex)).toEqual([-1, -1, 0, -1, -1, -1, -1]);
	});

	test("the table describes its keys", async () => {
		render(Harness, { items });
		await expect
			.element(page.getByRole("table"))
			.toHaveAccessibleDescription(
				"Arrow keys move between rows, Enter opens a row and Space selects it.",
			);
	});

	test("the arrow keys move the focus down and up, Home and End to the ends", async () => {
		await renderFocused();
		await userEvent.keyboard("{ArrowDown}{ArrowDown}");
		expect(focusedRow()).toBe("C item");
		await userEvent.keyboard("{ArrowUp}");
		expect(focusedRow()).toBe("B item");
		await userEvent.keyboard("{End}");
		expect(focusedRow()).toBe("G item");
		await userEvent.keyboard("{ArrowDown}");
		expect(focusedRow()).toBe("G item");
		await userEvent.keyboard("{Home}");
		expect(focusedRow()).toBe("A item");
		await userEvent.keyboard("{ArrowUp}");
		expect(focusedRow()).toBe("A item");
	});

	test("the focused row shows a focus ring", async () => {
		await renderFocused();
		await userEvent.keyboard("{ArrowDown}");
		const [first, second] = bodyRows();
		expect(getComputedStyle(second!, "::after").display).toBe("block");
		expect(getComputedStyle(first!, "::after").display).toBe("none");
	});

	test("Enter follows the row's link", async () => {
		await renderFocused({ links: true });
		await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
		expect(opened).toEqual(["/items/3"]);
	});

	test("Space selects and deselects the row", async () => {
		await renderFocused();
		await userEvent.keyboard("{ArrowDown}{ }");
		const second = bodyRows()[1]!;
		expect(second.dataset.state).toBe("selected");
		await expect.element(page.getByRole("checkbox", { name: "Select row" }).nth(1)).toBeChecked();
		await expect.element(page.getByText("1 of 7 rows selected")).toBeVisible();
		expect(focusedRow()).toBe("B item");

		await userEvent.keyboard("{ }");
		expect(second.dataset.state).toBeUndefined();
	});

	test("PageDown and PageUp move a screenful of rows, as far as the ends", async () => {
		await renderFocused();
		// A scroll area a few rows high.
		const area = document.querySelector<HTMLElement>("[data-slot=table-container]")!;
		const header = document.querySelector("thead")!;
		area.style.overflowY = "auto";
		area.style.height = `${header.offsetHeight + 3 * bodyRows()[0]!.offsetHeight}px`;

		await userEvent.keyboard("{PageDown}");
		expect(focusedRow()).not.toMatch(/^[AB] item$/);
		await userEvent.keyboard("{PageDown}{PageDown}{PageDown}");
		expect(focusedRow()).toBe("G item");

		await userEvent.keyboard("{PageUp}");
		expect(focusedRow()).not.toMatch(/^[FG] item$/);
		await userEvent.keyboard("{PageUp}{PageUp}{PageUp}");
		expect(focusedRow()).toBe("A item");
	});

	test("keys in a cell's controls keep their own meaning", async () => {
		render(Harness, { items });
		const checkbox = page.getByRole("checkbox", { name: "Select row" }).first();
		await checkbox.click();
		await userEvent.keyboard("{ArrowDown}");
		expect(document.activeElement).toBe(checkbox.element());
		await userEvent.keyboard("{ }");
		await expect.element(checkbox).not.toBeChecked();
	});

	test("Tab goes from the row to the controls in it", async () => {
		await renderFocused();
		await userEvent.keyboard("{ArrowDown}");
		await userEvent.tab();
		expect(document.activeElement).toBe(
			page.getByRole("checkbox", { name: "Select row" }).nth(1).element(),
		);
	});

	test("a row moved to scrolls into view, clear of the sticky header", async () => {
		await renderFocused();
		const area = document.querySelector<HTMLElement>("[data-slot=table-container]")!;
		const header = document.querySelector("thead")!;
		area.style.height = `${header.offsetHeight + 2 * bodyRows()[0]!.offsetHeight}px`;

		await userEvent.keyboard("{End}");
		const last = bodyRows().at(-1)!.getBoundingClientRect();
		expect(area.scrollTop).toBeGreaterThan(0);
		expect(last.bottom).toBeLessThanOrEqual(area.getBoundingClientRect().bottom + 1);

		await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
		const row = bodyRows()[1]!.getBoundingClientRect();
		expect(row.top).toBeGreaterThanOrEqual(header.getBoundingClientRect().bottom - 1);
	});
});

describe("when the rows change", () => {
	const moved = items.map((item) => (item.id === 7 ? { ...item, name: "AA item" } : item));

	test("the same control stays focused when its record moves", async () => {
		const { rerender } = render(Harness, { items, links: true });
		await expect.element(page.getByRole("table")).toBeVisible();
		const link = bodyRows()[6]!.querySelector("a")!;
		link.focus();
		await rerender({ items: moved });
		expect(bodyRows()[1]!.dataset.rowId).toBe("7");
		expect(document.activeElement).toBe(bodyRows()[1]!.querySelector("a"));
	});

	test("a window losing focus keeps its active control for a later move", async () => {
		const { rerender } = render(Harness, { items, links: true });
		await expect.element(page.getByRole("table")).toBeVisible();
		const link = bodyRows()[6]!.querySelector("a")!;
		link.focus();
		// Window blur sends focusout without changing the document's active element.
		link.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
		await Promise.resolve();
		expect(document.activeElement).toBe(link);
		await rerender({ items: moved });
		expect(document.activeElement).toBe(bodyRows()[1]!.querySelector("a"));
	});

	test("a focused row moves with its record and remains navigable", async () => {
		const { rerender } = render(Harness, { items });
		await expect.element(page.getByRole("table")).toBeVisible();
		bodyRows()[6]!.focus();
		await rerender({ items: moved });
		expect(focusedRow()).toBe("AA item");
		await userEvent.keyboard("{ArrowDown}");
		expect(focusedRow()).toBe("B item");
	});

	test("a control follows its record to another group", async () => {
		visit("/items?group=status");
		const { rerender } = render(Harness, { items, links: true });
		await expect.element(page.getByRole("table")).toBeVisible();
		const link = () => document.querySelector<HTMLAnchorElement>('tbody a[href="/items/3"]')!;
		link().focus();
		await rerender({
			items: items.map((item) => (item.id === 3 ? { ...item, status: "closed" as const } : item)),
		});
		expect(document.activeElement).toBe(link());
	});

	test("a focus change during removal wins", async () => {
		const { rerender } = render(Harness, { items });
		await expect.element(page.getByRole("table")).toBeVisible();
		const row = bodyRows()[2]!;
		const search = document.querySelector("input")!;
		row.focus();
		row.addEventListener("blur", () => search.focus(), { once: true });
		await rerender({ items: items.slice(3) });
		expect(document.activeElement).toBe(search);
	});

	test("when a record leaves, focus goes to the row at its index and arrows keep working", async () => {
		const { rerender } = render(Harness, { items });
		await expect.element(page.getByRole("table")).toBeVisible();
		bodyRows()[2]!.focus();
		await rerender({ items: items.filter((i) => i.id !== 3) });
		expect(focusedRow()).toBe("D item");
		await userEvent.keyboard("{ArrowDown}");
		expect(focusedRow()).toBe("E item");
	});

	test("a change leaves focus outside the table alone, even after blur", async () => {
		const { rerender } = render(Harness, { items });
		await expect.element(page.getByRole("table")).toBeVisible();
		bodyRows()[6]!.focus();
		const search = document.querySelector("input")!;
		search.focus();
		await rerender({ items: moved });
		expect(document.activeElement).toBe(search);
		search.blur();
		await rerender({ items });
		expect(document.activeElement).toBe(document.body);
	});

	test.each(["menu", "dialog", "listbox"])(
		"does not restore focus behind an open %s",
		async (role) => {
			const { rerender } = render(Harness, { items });
			await expect.element(page.getByRole("table")).toBeVisible();
			const overlay = document.createElement("div");
			overlay.setAttribute("role", role);
			overlay.dataset.state = "open";
			document.body.append(overlay);
			try {
				bodyRows()[6]!.focus();
				await rerender({ items: items.slice(0, -1) });
				expect(document.activeElement).toBe(document.body);
			} finally {
				overlay.remove();
			}
		},
	);
});
