/** Reads a workbook `toWorkbook()` made, as the text of its cells: for the specs and the e2e tests. */
import { inflateRawSync } from "node:zlib";

/** The files in a zip, by name, as its directory lists them. */
function unzip(zip: Buffer) {
	const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
	const files = new Map<string, string>();
	let at = zip.readUInt32LE(end + 16);
	for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
		const [packed, names, extra, comment] = [20, 28, 30, 32].map((offset, i) =>
			i ? zip.readUInt16LE(at + offset) : zip.readUInt32LE(at + offset),
		);
		const local = zip.readUInt32LE(at + 42);
		const name = zip.toString("utf8", at + 46, at + 46 + names);
		const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
		files.set(name, inflateRawSync(zip.subarray(start, start + packed)).toString("utf8"));
		at += 46 + names + extra + comment;
	}
	return files;
}

const plain = (xml: string) =>
	xml.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** The rows of the workbook's sheet: text as `"text"`, numbers as numbers, and what isn't there. */
export function readWorkbook(bytes: Uint8Array): (string | number | undefined)[][] {
	const sheet = unzip(Buffer.from(bytes)).get("xl/worksheets/sheet1.xml")!;
	return [...sheet.matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map(([, row]) => {
		const cells: (string | number | undefined)[] = [];
		for (const [, column, inside] of row.matchAll(/<c r="([A-Z]+)\d+"[^>]*>(.*?)<\/c>/gs)) {
			const place = Array.from(column).reduce((sum, c) => sum * 26 + c.charCodeAt(0) - 64, 0) - 1;
			const text = /<t [^>]*>(.*)<\/t>/s.exec(inside)?.[1];
			cells[place] = text === undefined ? Number(/<v>(.*)<\/v>/.exec(inside)![1]) : plain(text);
		}
		return Array.from(cells);
	});
}
