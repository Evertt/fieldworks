/** The credit notes list's search box: it finds a customer's by name, by code and by both. */
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import type { CreditNoteRow } from "#modules/invoices/list/credit-note-columns.ts";
import CreditNotesTable from "#modules/invoices/list/credit-notes-table.svelte";
import { visit } from "#unit/lib/components/data-table/fake-navigation.svelte.ts";
import { at, day } from "#unit/temporal-support.ts";

// The table keeps its state in the URL: a fake one, which `goto` changes. The other exports are
// what the customers' barrel imports, which the link in a row comes from.
vi.mock("$app/state", async () => ({
	...(await import("#unit/lib/components/data-table/fake-navigation.svelte.ts")),
	updated: { current: false },
}));
vi.mock("$app/navigation", async () => ({
	goto: (await import("#unit/lib/components/data-table/fake-navigation.svelte.ts")).goto,
	afterNavigate: () => {},
	beforeNavigate: () => {},
	refreshAll: async () => {},
	snapshot: () => {},
}));
vi.mock(
	"#lib/components/data-table/views.remote.ts",
	() => import("#unit/lib/components/data-table/fake-views.svelte.ts"),
);
vi.mock(
	"#lib/components/data-table/table-memory.remote.ts",
	() => import("#unit/lib/components/data-table/fake-table-memory.ts"),
);

beforeEach(() => page.viewport(1280, 800));
beforeEach(() => visit("/invoices/credit-notes"));

const creditNote = (id: number, customer: CreditNoteRow["customer"]): CreditNoteRow => ({
	id,
	number: `CN-${id}`,
	status: "sent",
	reason: "Agreed discount",
	issuedOn: day("2026-10-01"),
	settledOn: null,
	vatRate: 21,
	createdAt: at("2026-10-01 00:00"),
	customer,
	invoice: null,
	settlement: "refund",
	subtotal: 10_000,
	vat: 2100,
	total: 12_100,
});

// Two customers of the same name, which only their codes tell apart.
const creditNotes = [
	creditNote(1, { id: 1, code: "CUST-0001", name: "Acme" }),
	creditNote(2, { id: 2, code: "CUST-0002", name: "Bolt Logistics" }),
	creditNote(3, { id: 3, code: "CUST-0003", name: "Bolt Logistics" }),
];

/** The numbers of the credit notes shown, the newest first. */
const shown = () =>
	[...document.querySelectorAll("tbody tr")].flatMap(
		(row) => row.textContent?.match(/CN-\d+/)?.[0] ?? [],
	);

test.each([
	["name", "bolt", ["CN-3", "CN-2"]],
	["code", "cust-0002", ["CN-2"]],
	["unknown code", "cust-4040", []],
	["name and code", "bolt 0003", ["CN-3"]],
	["name with another's code: none", "acme 0003", []],
])("the search finds credit notes by their customer's %s", async (_by, search, found) => {
	await render(CreditNotesTable, { creditNotes });
	await expect.poll(shown).toEqual(["CN-3", "CN-2", "CN-1"]);

	await page.getByRole("textbox", { name: "Search credit notes…" }).fill(search);
	await expect.poll(shown).toEqual(found);
});
