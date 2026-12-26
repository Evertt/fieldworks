/**
 * A list as a spreadsheet: a CSV file of all the rows that match, with the columns the table shows,
 * each value as a spreadsheet can count and sort it (an amount in euros, a day as `2026-12-26`)
 * rather than as its cell has it. It goes in the way the user's language writes numbers, which is how
 * their spreadsheet program reads them: with a decimal comma, `;` separates the columns.
 */
import type { RowData } from "@tanstack/svelte-table";
import { createContext } from "svelte";

import { getTimeZone } from "#lib/dates.ts";
import { intlLocale } from "#lib/i18n/index.ts";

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

/** A number as the user's language writes it, without separating the thousands. */
function number(value: number, digits?: number) {
	return value.toLocaleString(intlLocale(), {
		useGrouping: false,
		minimumFractionDigits: digits,
		maximumFractionDigits: digits ?? 6,
	});
}

function text(value: unknown, money = false): string {
	if (value === null || value === undefined) return "";
	if (typeof value === "number") return money ? number(value / 100, 2) : number(value);
	if (value instanceof Temporal.Instant) {
		const local = value.toZonedDateTimeISO(getTimeZone());
		return `${local.toPlainDate().toString()} ${local.toPlainTime().toString({ smallestUnit: "minute" })}`;
	}
	if (value instanceof Temporal.PlainDate) return value.toString();
	if (typeof value !== "string") return "";
	// A spreadsheet would run text that starts like a formula, which anyone may have typed. A phone
	// number (`+31 6 …`) is none.
	return /^[=+\-@\t\r]/.test(value) && !/^\+[\d\s()-]+$/.test(value) ? `'${value}` : value;
}

/** The CSV of `rows` with the table's `columns`, their names on the first line. */
export function toSheet(columns: readonly SheetSource[], rows: readonly unknown[]): string {
	const separator = number(0.5).includes(",") ? ";" : ",";
	const cell = (value: string) =>
		/["\r\n]/.test(value) || value.includes(separator) ? `"${value.replaceAll('"', '""')}"` : value;
	const all = sheetColumns(columns);
	const lines = [
		all.map((column) => text(column.label())),
		...rows.map((row) => all.map((column) => text(column.value(row), column.money))),
	];
	// The mark at the start tells Excel it's UTF-8.
	return `\uFEFF${lines.map((line) => line.map(cell).join(separator)).join("\r\n")}\r\n`;
}

/** Saves the CSV `sheet` as the file `<name>.csv`. */
export function saveSheet(sheet: string, name: string) {
	const url = URL.createObjectURL(new Blob([sheet], { type: "text/csv;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = `${name.replaceAll(/[\\/:*?"<>|]/g, "-")}.csv`;
	link.click();
	URL.revokeObjectURL(url);
}

/** The rows of a client-side table that match, sorted. */
export const matchingRows = <TData extends RowData>(table: {
	getSortedRowModel(): { rows: { original: TData }[] };
}) => table.getSortedRowModel().rows.map((row) => row.original);
