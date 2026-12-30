/**
 * What the customer's column does in every list that has one (`customerColumn()`): what it shows and
 * links to, its place on a phone's card, and how it groups, filters, searches and exports. Each list's
 * own spec calls it (`customer-column.spec.ts`), a module's in the module. The lists of orders,
 * equipment, condition, maintenance and quotations search in their own query: their server specs
 * cover that.
 */
import type { ColumnDef } from "@tanstack/svelte-table";
import { describe, expect, test } from "vite-plus/test";

import type { Features } from "#lib/components/data-table/features.ts";
import { sheetColumns, sheetRows } from "#lib/components/data-table/sheet.ts";
import { createAppTable } from "#lib/components/data-table/table.svelte.ts";
import TwoLineCell from "#lib/components/data-table/two-line-cell.svelte";
import CustomerLink from "#lib/customers/ui/customer-link.svelte";

interface Row {
	id: number;
	customer: { id: number; code: string; name: string };
}

const row = (id: number, code: string, name: string): Row => ({
	id,
	customer: { id, code, name },
});
// Two customers of the same name, which only their codes tell apart.
const rows = [
	row(1, "CUST-0001", "Acme"),
	row(2, "CUST-0002", "Bolt Logistics"),
	row(3, "CUST-0003", "Bolt Logistics"),
];

const link = { component: CustomerLink, props: { code: "CUST-0001", name: "Acme" } };
const linkWithCode = { ...link, props: { ...link.props, withCode: true } };
const plainText = { component: TwoLineCell, props: { primary: "Acme", secondary: "CUST-0001" } };

/** The ways a list shows its customer. */
const cells = { link, linkWithCode, plainText };

/** Tests the customer's column among a list's `columns`: its `label`, and the way it's shown. */
export const testCustomerColumn = (
	list: string,
	columns: readonly unknown[],
	label: () => string,
	shownAs: keyof typeof cells,
) =>
	describe(`the customer in the list of ${list}`, () => {
		/** The list's own column, in a table of its own: the rows here have only a customer. */
		const tableOf = (state: object = {}) =>
			createAppTable<Row>({
				columns: (columns as ColumnDef<Features, Row, any>[]).filter(({ id }) => id === "customer"),
				data: rows,
				initialState: state,
			});
		const shown = (state: object) =>
			tableOf(state)
				.getRowModel()
				.rows.map(({ original }) => original.customer.code);

		test("shows the customer its own way, under its own label, by name on a phone's card", () => {
			const [first] = tableOf().getRowModel().rows;
			const [customer] = first.getAllCells();
			const { cell: render, meta } = customer.column.columnDef;
			const rendered = (render as (context: unknown) => unknown)(customer.getContext());
			expect(rendered).toMatchObject(cells[shownAs]);
			if (shownAs === "link") expect(rendered).not.toHaveProperty("props.withCode", true);
			expect(meta).toMatchObject({ label, card: "plain" });
		});

		test("filters and groups by code, which tells customers of the same name apart", () => {
			expect(shown({ columnFilters: [{ id: "customer", value: ["CUST-0002"] }] })).toEqual([
				"CUST-0002",
			]);
			const { rows: found } = tableOf().getRowModel();
			expect(found.map((each) => each.getGroupingValue("customer"))).toEqual([
				"CUST-0001",
				"CUST-0002",
				"CUST-0003",
			]);
		});

		test.each([
			["name", "bolt", ["CUST-0002", "CUST-0003"]],
			["code", "cust-0002", ["CUST-0002"]],
			["name and code", "bolt 0003", ["CUST-0003"]],
			["name with another's code: none", "acme 0003", []],
		])("is found in the browser by %s", (_by, search, found) => {
			expect(shown({ globalFilter: search })).toEqual(found);
		});

		test("has its name and its code in the spreadsheet", () => {
			const sheet = sheetColumns(tableOf().getAllLeafColumns());
			expect(sheetRows(sheet, rows.slice(0, 2))).toEqual([
				[label(), m.common_table_customer_code()],
				["Acme", "CUST-0001"],
				["Bolt Logistics", "CUST-0002"],
			]);
		});
	});
