/**
 * Writes the data of a libsql database (a file, or Turso) as JSON, for the Durable Object's import
 * (`POST /_ops/import`, see `import.ts`), which replaces the data of the tables it holds; with a
 * folder, also the files of the file store in it (`PHOTOS_DIR`, `.photos` by default: the orders'
 * photos, the units' documents, the defects' photos), which the import puts in the `PHOTOS` bucket
 * under the same keys. CI exports the demo data so, its seeded documents and photos with it:
 *
 *     node cloudflare/export-database.ts file:local.db .photos > export.json
 *     curl -X POST https://<worker>/_ops/import -H "Authorization: Bearer $OPS_TOKEN" --data-binary @export.json
 *
 * For Turso, `DATABASE_AUTH_TOKEN` is read from the environment. Both databases must be at the same
 * schema (both fully migrated). The import is one request, so a database of tens of megabytes is
 * fine, much larger ones not (Workers take at most 100 MB per request, and a file takes a third more
 * in base64 than its size): those go in parts (`upload-database.ts`).
 *
 * The tables come parents first (`parentsFirst()`), which the import keeps: it inserts in this order
 * and deletes in the reverse.
 */
import { readFile } from "node:fs/promises";

import { createClient } from "@libsql/client";

import { lastIdsQuery, parentsFirst, storedFiles, tablesQuery } from "./database-export.ts";
import type { DatabaseExport, ExportedTable } from "./import.ts";

const [url, filesFolder] = process.argv.slice(2);
if (!url) {
	console.error("Usage: node cloudflare/export-database.ts <libsql url> [<file store folder>]");
	process.exit(1);
}
const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined });

const { rows: tables } = await client.execute(tablesQuery);
const references = new Map<string, string[]>();
for (const { name } of tables) {
	const { rows } = await client.execute({
		sql: 'select distinct "table" from pragma_foreign_key_list(?)',
		args: [name],
	});
	references.set(
		name as string,
		rows.map((row) => row.table as string),
	);
}

const data: DatabaseExport = {
	tables: {},
	files: await Promise.all(
		(filesFolder ? await storedFiles(filesFolder) : []).map(async ({ path, ...file }) => ({
			...file,
			base64: (await readFile(path)).toString("base64"),
		})),
	),
};
const lastIds = new Map(
	(await client.execute(lastIdsQuery)).rows.map(({ name, seq }) => [name as string, Number(seq)]),
);
for (const name of parentsFirst(references)) {
	const result = await client.execute(`select * from "${name}"`);
	data.tables[name] = {
		columns: result.columns,
		rows: result.rows.map((row) =>
			result.columns.map((column) => row[column] as ExportedTable["rows"][number][number]),
		),
		lastId: lastIds.get(name),
	};
}
process.stdout.write(JSON.stringify(data));
client.close();
