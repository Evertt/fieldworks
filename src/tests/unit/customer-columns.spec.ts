/**
 * The customer's column in every list that has one (`customerColumn()`): what it shows and links to,
 * its place on a phone's card, and how it groups, filters, searches and exports. The lists of orders,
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
import { equipmentColumns } from "#lib/equipment/list/columns.ts";
import { orderColumns } from "#lib/orders/list/columns.ts";
import { columns as condition } from "#modules/condition/list/columns.ts";
import { columns as contracts } from "#modules/contracts/list/columns.ts";
import { columns as invoices } from "#modules/invoices/list/columns.ts";
import { creditNoteColumns as creditNotes } from "#modules/invoices/list/credit-note-columns.ts";
import { columns as maintenance } from "#modules/maintenance/list/columns.ts";
import { columns as quotations } from "#modules/quotations/list/columns.ts";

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

const lists: [string, readonly unknown[], () => string, object][] = [
	["invoices", invoices, m.invoices_column_customer, linkWithCode],
	["credit notes", creditNotes, m.invoices_column_customer, linkWithCode],
	["contracts", contracts, m.contracts_customer, plainText],
	["orders", orderColumns(), m.orders_column_customer, linkWithCode],
	["equipment", equipmentColumns(), m.equipment_column_customer, linkWithCode],
	["condition", condition, m.condition_column_customer, link],
	["maintenance", maintenance, m.maintenance_column_customer, linkWithCode],
	["quotations", quotations, m.orders_customer, linkWithCode],
];

describe.each(lists)("the customer in the list of %s", (_list, columns, label, cell) => {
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
		expect(rendered).toMatchObject(cell);
		if (cell === link) expect(rendered).not.toHaveProperty("props.withCode", true);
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
