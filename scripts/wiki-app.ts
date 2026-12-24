/**
 * What the wiki's diagrams draw of the app that only its server code or its folders say, as the
 * virtual module `virtual:wiki-app` (`vite.config.ts`): the database's tables, and where each module
 * plugs into the rest. A browser can't import either, and a copy in the wiki would drift, so this
 * reads them at build time and when the dev server starts:
 *
 * - `tables`: the newest snapshot drizzle-kit wrote of the schema (`drizzle/meta`), which
 *   `pnpm db:generate` makes with each migration. Each has its columns, its primary key and its
 *   references, without `organization_id`, which nearly every table has.
 * - `modules`: per module, the places it adds something to (its folders under `slots/` and its files
 *   in `form-parts/`, such as `orders.detail.side` and `orders.form`) and the hooks its server code
 *   contributes to (`contribute(saving, …)`).
 */
import { globSync, readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";

import type { Plugin } from "vite-plus";

const virtualId = "virtual:wiki-app";
const resolvedId = `\0${virtualId}`;

/** The column that ties a row to its organization, left out of the drawings. */
const tenantColumn = "organization_id";

/** A table as the wiki draws it. */
interface WikiTable {
	columns: string[];
	primaryKey: string[];
	/** The tables it refers to, each with its columns that hold the reference. */
	references: { to: string; columns: string[] }[];
}

/** What of drizzle-kit's snapshot this reads. */
interface Snapshot {
	tables: Record<
		string,
		{
			columns: Record<string, { name: string; primaryKey: boolean }>;
			foreignKeys: Record<string, { tableTo: string; columnsFrom: string[] }>;
			compositePrimaryKeys: Record<string, { columns: string[] }>;
		}
	>;
}

const withoutTenant = (columns: string[]) => columns.filter((column) => column !== tenantColumn);

/** The tables of the newest snapshot in `meta` (`0064_snapshot.json`), by name. */
function readTables(meta: string): Record<string, WikiTable> {
	const newest = readdirSync(meta)
		.filter((file) => file.endsWith("_snapshot.json"))
		.sort()
		.at(-1);
	if (!newest) throw new Error(`No schema snapshot in ${meta}`);
	const { tables } = JSON.parse(readFileSync(join(meta, newest), "utf8")) as Snapshot;
	return Object.fromEntries(
		Object.entries(tables).map(([name, table]) => {
			const columns = Object.values(table.columns);
			return [
				name,
				{
					columns: withoutTenant(columns.map((column) => column.name)),
					primaryKey: withoutTenant([
						...columns.filter((column) => column.primaryKey).map((column) => column.name),
						...Object.values(table.compositePrimaryKeys).flatMap((key) => key.columns),
					]),
					references: Object.values(table.foreignKeys)
						.map((key) => ({ to: key.tableTo, columns: withoutTenant(key.columnsFrom) }))
						.filter((reference) => reference.columns.length > 0),
				},
			];
		}),
	);
}

/** Where each module in `dir` (`src/modules`) plugs into the rest, by its id. */
function readModulePlaces(dir: string) {
	const inModule = (id: string, pattern: string) =>
		globSync(pattern, { cwd: join(dir, id) })
			.map((file) => file.split(sep).join("/"))
			.sort();
	const unique = (names: string[]) => [...new Set(names)].sort();
	const ids = globSync("*/module.ts", { cwd: dir }).map((file) => file.split(sep)[0]);
	return Object.fromEntries(
		ids.sort().map((id) => [
			id,
			{
				places: unique([
					...inModule(id, "slots/*/*.svelte").map((file) => file.split("/")[1]),
					...inModule(id, "form-parts/*.ts").map((file) =>
						file.slice("form-parts/".length, -".ts".length),
					),
				]),
				hooks: unique(
					inModule(id, "server/**/*.ts").flatMap((file) =>
						[...readFileSync(join(dir, id, file), "utf8").matchAll(/\bcontribute\(\s*(\w+)/g)].map(
							(match) => match[1],
						),
					),
				),
			},
		]),
	);
}

/** Serves `virtual:wiki-app`: `{ tables, modules }` as its default export. */
export function wikiAppPlugin(root: string): Plugin {
	return {
		name: "wiki-app",
		resolveId(id) {
			if (id === virtualId) return resolvedId;
		},
		load(id) {
			if (id !== resolvedId) return;
			const app = {
				tables: readTables(join(root, "drizzle/meta")),
				modules: readModulePlaces(join(root, "src/modules")),
			};
			return `export default ${JSON.stringify(app)};`;
		},
	};
}
