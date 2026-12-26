/**
 * Writing a CSV file for a spreadsheet program, in the way the user's language writes numbers, which
 * is how their program reads them: with a decimal comma, `;` separates the columns. (Reading one is
 * `#lib/imports/csv.ts`, which takes both.)
 */
import { getTimeZone } from "#lib/dates.ts";
import { intlLocale } from "#lib/i18n/index.ts";

/** An amount in cents, which a file has in euros. */
export class Cents {
	constructor(readonly value: number) {}
}

/** A number as the user's language writes it, without separating the thousands. */
function number(value: number, digits?: number) {
	return value.toLocaleString(intlLocale(), {
		useGrouping: false,
		minimumFractionDigits: digits,
		maximumFractionDigits: digits ?? 6,
	});
}

/** A value as a spreadsheet can count and sort it: a day as `2026-12-26`. */
function text(value: unknown): string {
	if (value instanceof Cents) return number(value.value / 100, 2);
	if (typeof value === "number") return number(value);
	if (value instanceof Temporal.Instant) {
		const local = value.toZonedDateTimeISO(getTimeZone());
		return `${local.toPlainDate().toString()} ${local.toPlainTime().toString({ smallestUnit: "minute" })}`;
	}
	if (value instanceof Temporal.PlainDate) return value.toString();
	if (typeof value !== "string") return "";
	// A spreadsheet would run text that starts like a formula, which anyone may have typed. A phone
	// number (`+31 6 …`) is none.
	const formula = /^\s*[=+\-@]|^[\t\r\n]/.test(value) && !/^\+[\d\s()-]+$/.test(value);
	return formula ? `'${value}` : value;
}

/** The CSV of `rows`, the first of them the columns' names. */
export function writeCsv(rows: readonly (readonly unknown[])[]): string {
	const separator = number(0.5).includes(",") ? ";" : ",";
	const cell = (value: unknown) => {
		const written = text(value);
		return /["\r\n]/.test(written) || written.includes(separator)
			? `"${written.replaceAll('"', '""')}"`
			: written;
	};
	// The mark at the start tells Excel it's UTF-8.
	return `\uFEFF${rows.map((row) => row.map(cell).join(separator)).join("\r\n")}\r\n`;
}

/** Saves `csv` as the file `<name>.csv`. */
export function saveCsv(csv: string, name: string) {
	const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = `${name.replaceAll(/[\\/:*?"<>|]/g, "-")}.csv`;
	link.click();
	URL.revokeObjectURL(url);
}
