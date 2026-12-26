/**
 * A list as a spreadsheet (`#lib/spreadsheet.ts`): all the rows that match, with the columns the
 * table shows, each with its value rather than what its cell makes of it (`meta.sheetValue`,
 * `meta.sheet`).
 */
import { createContext } from "svelte";

import type { SheetValue } from "#lib/spreadsheet.ts";

import { columnLabel, type DataTableColumnMeta, type SheetColumn } from "./features.ts";

/** What `ViewOptions` needs of a list to download it (`ListLayout` sets it). */
export interface ListSheet {
	/** All its rows that match, sorted. */
	rows: () => Promise<unknown[]>;
	/** Whether the table is still waiting for the rows the user asked for. */
	readonly loading: boolean;
}

export const [getListSheet, setListSheet, hasListSheet] = createContext<ListSheet>();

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

/**
 * The columns of the sheet: those the table shows, and those it never does but searches by (a serial
 * number, which another column's cell has under its value), each followed by its own `sheet` columns.
 */
export function sheetColumns(columns: readonly SheetSource[]): SheetColumn[] {
	return columns.flatMap((column) => {
		const { accessorFn } = column;
		const { meta } = column.columnDef;
		if (!accessorFn || !meta?.label || meta.sheet === false) return [];
		if (!column.getIsVisible() && column.getCanHide()) return [];
		const value = (row: unknown): SheetValue => {
			const found = accessorFn(row, 0);
			if (found === null || found === undefined || found === "")
				// What the table calls its rows without one, but not among days or amounts.
				return meta.filter === undefined || meta.filter === "set" ? meta.none?.() : null;
			return meta.sheetValue ? meta.sheetValue(found) : (found as SheetValue);
		};
		return [
			{ label: meta.sheetLabel ?? (() => columnLabel(column)), value },
			...(meta.sheet ?? []),
		];
	});
}

/** The sheet's rows, the columns' names first. */
export const sheetRows = (columns: readonly SheetColumn[], rows: readonly unknown[]) => [
	columns.map((column) => column.label()),
	...rows.map((row) => columns.map((column) => column.value(row))),
];
