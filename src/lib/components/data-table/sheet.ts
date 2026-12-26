/**
 * A list as a spreadsheet: a CSV file (`#lib/csv.ts`) of all the rows that match, with the columns
 * the table shows, each with its value rather than what its cell makes of it.
 */
import type { RowData } from "@tanstack/svelte-table";
import { createContext } from "svelte";

import { Cents, writeCsv } from "#lib/csv.ts";

import { columnLabel, type DataTableColumnMeta, type SheetColumn } from "./features.ts";

/** What gives all of a table's rows that match, for `ViewOptions` to download (`ListLayout` sets it). */
export const [getAllRows, setAllRows, hasAllRows] = createContext<() => Promise<unknown[]>>();

/** Beside a customer's name: their code, which other systems know them by. */
export const customerCode: SheetColumn = {
	label: m.common_table_customer_code,
	value: (row: { customer: { code: string } }) => row.customer.code,
};

/** What this reads of a column (one of TanStack's). */
interface SheetSource {
	id: string;
	accessorFn?: (row: any, index: number) => unknown;
	columnDef: { meta?: DataTableColumnMeta };
	getIsVisible(): boolean;
	getCanHide(): boolean;
}

/** A value's name as its column shows it: an enum's label, a country's name. */
function named(value: string, meta: DataTableColumnMeta) {
	const option = meta.filterOptions?.find((one) => one.value === value);
	return option?.label ?? meta.clickFilter?.(value) ?? meta.groupLabel?.(value) ?? value;
}

/**
 * The columns of the file: those the table shows, and those it never does but searches by (a serial
 * number, which another column's cell has under its value), each followed by its own `sheet` columns.
 */
function sheetColumns(columns: readonly SheetSource[]): SheetColumn[] {
	return columns.flatMap((column) => {
		const { accessorFn } = column;
		const { meta } = column.columnDef;
		if (!accessorFn || !meta?.label || meta.sheet === false) return [];
		if (!column.getIsVisible() && column.getCanHide()) return [];
		return [
			{
				label: () => columnLabel(column),
				value: (row: unknown) => {
					const value = accessorFn(row, 0);
					return typeof value === "string" ? named(value, meta) : value;
				},
				money: meta.money ?? meta.filter === "moneyRange",
			},
			...(meta.sheet ?? []),
		];
	});
}

/** The CSV of `rows` with the table's `columns`, their names on the first line. */
export function toSheet(columns: readonly SheetSource[], rows: readonly unknown[]): string {
	const all = sheetColumns(columns);
	return writeCsv([
		all.map((column) => column.label()),
		...rows.map((row) =>
			all.map(({ value, money }) => {
				const found = value(row);
				return money && typeof found === "number" ? new Cents(found) : found;
			}),
		),
	]);
}

/** The rows of a client-side table that match, sorted. */
export const matchingRows = <TData extends RowData>(table: {
	getSortedRowModel(): { rows: { original: TData }[] };
}) => table.getSortedRowModel().rows.map((row) => row.original);
