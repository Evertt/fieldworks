/**
 * The customer's column in the lists of what customers have: orders, units, invoices, and so on.
 * Only types are imported here, so that a list's columns can be made with it wherever the
 * customers' barrel is loaded from.
 */
import type { SheetColumn } from "#lib/components/data-table/features.ts";
import type { AppColumnHelper } from "#lib/components/data-table/table.svelte.ts";

/** What the column reads of a row. */
interface CustomerOwned {
	customer: { code: string; name: string };
}

/** In a list's spreadsheet, beside a customer's name: their code, which other systems know them by. */
export const customerCode: SheetColumn = {
	label: m.common_table_customer_code,
	value: (row: CustomerOwned) => row.customer.code,
};

/**
 * The column `customer` of a list, made with the list's own column helper: sorted by the customer's
 * name; filtered (`?customer=CUST-0001`) and grouped by their code, as two can have the same name;
 * found by either in the browser's search; both in the spreadsheet. The list says what it's called
 * and what its cell shows:
 *
 * ```ts
 * customer: customerColumn(column, {
 * 	label: m.orders_column_customer,
 * 	cell: ({ code, name }) => renderComponent(CustomerLink, { code, name, withCode: true }),
 * }),
 * ```
 *
 * A server list searches in its own query (`search` in its `ListSql`), which has to name both too.
 */
export const customerColumn = <Row extends CustomerOwned>(
	column: AppColumnHelper<Row>,
	{ label, cell }: { label: () => string; cell: (customer: Row["customer"]) => unknown },
) =>
	column.accessor((row) => row.customer.name, {
		id: "customer",
		cell: ({ row }) => cell(row.original.customer),
		getGroupingValue: (row) => row.customer.code,
		meta: {
			sheet: [customerCode],
			card: "plain",
			label,
			alsoSearch: (row: Row) => row.customer.code,
		},
	});
