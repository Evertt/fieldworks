/**
 * Making a spreadsheet to download: an Excel workbook (`.xlsx`) of one sheet, which Numbers and Google
 * Sheets open too. Unlike a CSV it says what each value is, so it reads the same whatever language or
 * region the program has: a serial number stays text (`000123`), a day is a day, an amount has its
 * cents, and text is never run as a formula.
 */
import { getTimeZone } from "#lib/dates.ts";

/** An amount in cents, which the sheet has in euros. */
export class Cents {
	constructor(readonly value: number) {}
}

/** What a cell can hold; nothing for an empty one. */
export type SheetValue =
	| string
	| number
	| Cents
	| Temporal.PlainDate
	| Temporal.Instant
	| null
	| undefined;

/** The styles in `styles`, by their place there. */
const style = { plain: 0, day: 1, moment: 2, money: 3, heading: 4 };
const styles =
	`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
	`<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
	`<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
	`<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5">` +
	// The program's own formats for a day (14), a day and time (22) and two decimals (4).
	[0, 14, 22, 4]
		.map(
			(format) =>
				`<xf numFmtId="${format}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`,
		)
		.join("") +
	`<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** The most text a cell holds. */
const MAX_TEXT = 32_767;

/** Text as XML has it, without the control characters it can't. */
const escaped = (text: string) =>
	text
		.slice(0, MAX_TEXT)
		.replace(
			// oxlint-disable-next-line no-control-regex -- those are what it takes out
			/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g,
			"",
		)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");

/** Days are counted from here. */
const FIRST_DAY = Temporal.PlainDate.from("1899-12-30");
const serial = (day: Temporal.PlainDate) => FIRST_DAY.until(day, { largestUnit: "days" }).days;

/** A column's name by its place: A, B, …, Z, AA. */
function letters(index: number): string {
	const rest = Math.floor(index / 26);
	return (rest ? letters(rest - 1) : "") + String.fromCharCode(65 + (index % 26));
}

function cell(value: SheetValue, at: string, heading: boolean): string {
	const number = (of: number, s: number) => `<c r="${at}" s="${s}"><v>${of}</v></c>`;
	if (value === null || value === undefined || value === "") return "";
	if (typeof value === "string")
		return `<c r="${at}" s="${heading ? style.heading : style.plain}" t="inlineStr"><is><t xml:space="preserve">${escaped(value)}</t></is></c>`;
	if (typeof value === "number") return number(value, style.plain);
	if (value instanceof Cents) return number(value.value / 100, style.money);
	if (value instanceof Temporal.PlainDate) return number(serial(value), style.day);
	if (value instanceof Temporal.Instant) {
		const local = value.toZonedDateTimeISO(getTimeZone());
		const minutes = local.hour * 60 + local.minute;
		return number(serial(local.toPlainDate()) + minutes / 1440, style.moment);
	}
	// A column whose value isn't one has to say what it is in a sheet: an empty cell would be wrong.
	throw new TypeError(`A spreadsheet can't show ${JSON.stringify(value)}`);
}

/** How wide a column is, in characters: its longest text, within reason. */
const width = (rows: readonly (readonly SheetValue[])[], column: number) =>
	Math.min(
		60,
		rows.reduce((most, row) => {
			const value = row[column];
			return Math.max(most, typeof value === "string" ? value.length + 2 : 0);
		}, 12),
	);

function sheet(rows: readonly (readonly SheetValue[])[]) {
	const columns = rows[0].map((_, i) => {
		const place = i + 1;
		return `<col min="${place}" max="${place}" width="${width(rows, i)}" customWidth="1"/>`;
	});
	const lines = rows.map((row, y) => {
		const cells = row.map((value, x) => cell(value, `${letters(x)}${y + 1}`, y === 0));
		return `<row r="${y + 1}">${cells.join("")}</row>`;
	});
	return (
		`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
		// The headings stay in view.
		`<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
		`<cols>${columns.join("")}</cols><sheetData>${lines.join("")}</sheetData></worksheet>`
	);
}

const officeDocument = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const relationships = (targets: Record<string, string>) =>
	`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${Object.entries(
		targets,
	)
		.map(
			([type, to], i) =>
				`<Relationship Id="rId${i + 1}" Type="${officeDocument}/${type}" Target="${to}"/>`,
		)
		.join("")}</Relationships>`;
const contentType = (part: string, type: string) =>
	`<Override PartName="/xl/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`;

/** The workbook of `rows`, the first of them the columns' names. */
export async function toWorkbook(rows: readonly (readonly SheetValue[])[]): Promise<Blob> {
	const parts = {
		"[Content_Types].xml":
			`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
			`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
			`${contentType("workbook", "sheet.main")}${contentType("styles", "styles")}${contentType("worksheets/sheet1", "worksheet")}</Types>`,
		"_rels/.rels": relationships({ officeDocument: "xl/workbook.xml" }),
		"xl/workbook.xml": `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${officeDocument}"><sheets><sheet name="1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
		"xl/_rels/workbook.xml.rels": relationships({
			worksheet: "worksheets/sheet1.xml",
			styles: "styles.xml",
		}),
		"xl/styles.xml": styles,
		"xl/worksheets/sheet1.xml": sheet(rows),
	};
	const declared = Object.entries(parts).map(
		([name, xml]) =>
			[name, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`] as const,
	);
	return new Blob(await zip(declared), {
		type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	});
}

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c;
});
function crc32(bytes: Uint8Array) {
	let c = 0xffffffff;
	for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

/** Whole numbers one after another, each in so many bytes, least first. */
function numbers(...values: [value: number, size: 2 | 4][]) {
	const view = new DataView(new ArrayBuffer(values.reduce((sum, [, size]) => sum + size, 0)));
	let at = 0;
	for (const [value, size] of values) {
		if (size === 2) view.setUint16(at, value, true);
		else view.setUint32(at, value, true);
		at += size;
	}
	return new Uint8Array(view.buffer);
}

/** The bytes of a zip file with `files`, which is what a workbook is. */
async function zip(files: readonly (readonly [name: string, text: string])[]) {
	const encoder = new TextEncoder();
	const body: Uint8Array<ArrayBuffer>[] = [];
	const directory: Uint8Array<ArrayBuffer>[] = [];
	const size = (chunks: Uint8Array[]) => chunks.reduce((sum, chunk) => sum + chunk.length, 0);
	for (const [name, text] of files) {
		const path = encoder.encode(name);
		const bytes = encoder.encode(text);
		const packed = new Uint8Array(
			await new Response(
				new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw")),
			).arrayBuffer(),
		);
		// Version 2.0, UTF-8 names, deflated, dated 1 January 1980.
		const about = numbers(
			[20, 2],
			[0x0800, 2],
			[8, 2],
			[0, 2],
			[0x21, 2],
			[crc32(bytes), 4],
			[packed.length, 4],
			[bytes.length, 4],
			[path.length, 2],
			[0, 2],
		);
		const offset = size(body);
		directory.push(
			numbers([0x02014b50, 4], [20, 2]),
			about,
			numbers([0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]),
			path,
		);
		body.push(numbers([0x04034b50, 4]), about, path, packed);
	}
	const end = numbers(
		[0x06054b50, 4],
		[0, 2],
		[0, 2],
		[files.length, 2],
		[files.length, 2],
		[size(directory), 4],
		[size(body), 4],
		[0, 2],
	);
	return [...body, ...directory, end];
}

/** Saves the workbook as the file `<name>.xlsx`. */
export function saveWorkbook(workbook: Blob, name: string) {
	const url = URL.createObjectURL(workbook);
	const link = document.createElement("a");
	link.href = url;
	link.download = `${name.replaceAll(/[\\/:*?"<>|]/g, "-")}.xlsx`;
	link.click();
	// Not at once: a browser may still be reading it.
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
