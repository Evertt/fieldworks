/**
 * Replaces the data of a Worker's Durable Object with a local libsql file's, and its file store's
 * files, in parts: for a database too large for one import (`export-database.ts`; a Worker takes at
 * most 100 MB per request, and holds 128 MB).
 *
 *     OPS_TOKEN=… node cloudflare/upload-database.ts <file.db> <file store folder> https://<worker>
 *
 * The files go first, as a store is always written: before the rows that point to them. Then every
 * table is emptied, and filled parents first. The app is up meanwhile with half the data, so it's for
 * staging, or a Worker nobody uses yet. A run that failed starts over; `--skip-files` leaves out the
 * files, once they're there.
 */
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";

import { lastIdsQuery, parentsFirst, storedFiles, tablesQuery } from "./database-export.ts";
import type { DatabaseExport, ExportedFile, ExportedTable } from "./import.ts";

/** How much goes in a part, as JSON: well under what one call to the object takes (32 MB). */
const PART_BYTES = 8_000_000;
/** How many files go in a part: each is a call to the bucket, of which a request may make some. */
const PART_FILES = 200;

const { positionals, values } = parseArgs({
	allowPositionals: true,
	options: { "skip-files": { type: "boolean" } },
});
const [file, folder, worker] = positionals;
const token = process.env.OPS_TOKEN;
if (!file || !folder || !worker || !token) {
	console.error(
		"Usage: OPS_TOKEN=… node cloudflare/upload-database.ts <file.db> <file store folder> <worker url> [--skip-files]",
	);
	process.exit(1);
}

/**
 * Sends a part, up to five times. A connection that drops may have saved the part: then the next try
 * is refused for rows that exist, which says it's there.
 */
async function send(part: DatabaseExport, append: boolean) {
	const body = JSON.stringify(part);
	let unsure = false;
	for (let attempt = 1; ; attempt++) {
		let problem: string;
		try {
			const response = await fetch(new URL(`/_ops/import${append ? "?append" : ""}`, worker), {
				method: "POST",
				headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
				body,
			});
			if (response.ok) return;
			problem = `${response.status}: ${(await response.text()).slice(0, 300)}`;
			if (append && unsure && /UNIQUE constraint failed/.test(problem)) return;
			// Refused by the import itself, which rolled back: another try gives the same answer.
			if (response.status === 403 || /constraint failed|^500: Not /.test(problem)) {
				throw new Error(problem, { cause: "refused" });
			}
			unsure = true;
		} catch (error) {
			if (error instanceof Error && error.cause === "refused") throw error;
			problem = String(error);
			unsure = true;
		}
		if (attempt === 5) throw new Error(problem);
		console.error(`Attempt ${attempt} failed (${problem}), trying again`);
		await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
	}
}

const db = new DatabaseSync(file, { readOnly: true });
const names = db
	.prepare(tablesQuery)
	.all()
	.map((row) => String(row.name));
const columns = new Map(
	names.map((name) => [
		name,
		db
			.prepare("select name from pragma_table_info(?)")
			.all(name)
			.map((row) => String(row.name)),
	]),
);
const ordered = parentsFirst(
	new Map(
		names.map((name) => [
			name,
			db
				.prepare('select distinct "table" from pragma_foreign_key_list(?)')
				.all(name)
				.map((row) => String(row.table)),
		]),
	),
);

if (!values["skip-files"]) {
	const stored = await storedFiles(folder);
	let part: ExportedFile[] = [];
	let bytes = 0;
	for (const [index, { path, key, contentType }] of stored.entries()) {
		const base64 = (await readFile(path)).toString("base64");
		part.push({ key, contentType, base64 });
		bytes += base64.length;
		if (bytes >= PART_BYTES || part.length === PART_FILES || index === stored.length - 1) {
			await send({ tables: {}, files: part }, true);
			console.log(`files ${index + 1}/${stored.length}`);
			part = [];
			bytes = 0;
		}
	}
}

// The highest ids go along here, so no part that follows, nor a run that fails halfway, forgets them.
const lastIds = new Map(
	db
		.prepare(lastIdsQuery)
		.all()
		.map(({ name, seq }) => [String(name), Number(seq)]),
);
const empty: DatabaseExport["tables"] = Object.fromEntries(
	ordered.map((name) => [
		name,
		{ columns: columns.get(name)!, rows: [], lastId: lastIds.get(name) },
	]),
);
await send({ tables: empty, files: [] }, false);
console.log("emptied the tables");

let part: Record<string, ExportedTable> = {};
let bytes = 0;
let sent = 0;
async function flush() {
	if (!bytes) return;
	await send({ tables: part, files: [] }, true);
	part = {};
	bytes = 0;
}
for (const name of ordered) {
	const table = columns.get(name)!;
	for (const row of db.prepare(`select * from "${name}"`).iterate()) {
		const values = table.map((column) => row[column] as ExportedTable["rows"][number][number]);
		(part[name] ??= { columns: table, rows: [] }).rows.push(values);
		bytes += JSON.stringify(values).length;
		sent++;
		if (bytes >= PART_BYTES) {
			await flush();
			console.log(`rows ${sent} (${name})`);
		}
	}
}
await flush();
db.close();
console.log(`Uploaded ${sent} rows.`);
