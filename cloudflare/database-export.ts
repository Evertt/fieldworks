/**
 * Reading a libsql database and its file store for the Durable Object's import (`import.ts`):
 * shared by the export in one piece (`export-database.ts`) and the upload in parts
 * (`upload-database.ts`).
 */
import { readdir } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";

/** The tables to export: not SQLite's own, nor the migrations' log (the Durable Object keeps its own). */
export const tablesQuery =
	"select name from sqlite_master where type = 'table' and name not like 'sqlite\\_%' escape '\\' and name != '__drizzle_migrations'";

/** The highest id each table ever gave (`ExportedTable.lastId`), for those that ever gave one. */
export const lastIdsQuery = "select name, seq from sqlite_sequence";

/**
 * The tables, by name with those their foreign keys reference, with every table after the tables it
 * references (a cycle's tables, which no order satisfies, last, by name). The import defers the keys,
 * but SQLite looks for a parent's children when it inserts the parent while any key is unsatisfied: a
 * full scan of each child table per parent row where the key has no index. In this order no key is
 * unsatisfied, and each check is one lookup of the parent.
 */
export function parentsFirst(references: ReadonlyMap<string, readonly string[]>) {
	const parents = new Map(
		[...references].map(([name, tables]) => [
			name,
			new Set(tables.filter((table) => table !== name && references.has(table))),
		]),
	);
	const ordered: string[] = [];
	let ready = [...parents.keys()].filter((name) => !parents.get(name)!.size);
	while (ready.length) {
		ordered.push(...ready);
		for (const name of ready) parents.delete(name);
		for (const tables of parents.values()) for (const name of ready) tables.delete(name);
		ready = [...parents.keys()].filter((name) => !parents.get(name)!.size);
	}
	return [...ordered, ...[...parents.keys()].sort()];
}

/** The types of the files the app stores, by extension; the import gives the bucket's objects them. */
const contentTypes: Record<string, string> = {
	".pdf": "application/pdf",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** Every file in the store's `folder` (none if there's no such folder): its path, and its key there. */
export async function storedFiles(folder: string) {
	let entries;
	try {
		entries = await readdir(folder, { recursive: true, withFileTypes: true });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
		throw error;
	}
	return entries
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name))
		.toSorted()
		.map((path) => ({
			path,
			key: relative(folder, path).split(sep).join("/"),
			contentType: contentTypes[extname(path).toLowerCase()] ?? "application/octet-stream",
		}));
}
