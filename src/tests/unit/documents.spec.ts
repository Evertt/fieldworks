/**
 * A record's documents are kept one way (`docs/agents/kit.md`, "Server code"): on the server with
 * `defineDocuments()`, in its forms with `documentSchemas()`, on the page with `<DocumentsCard>`.
 * These specs refuse a hand-written one, and a kind that's only half there: one without a route or a
 * daily sweep, or whose files the mobile app doesn't know, where a link to one would do nothing.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vite-plus/test";

import folders from "../../mobile/files.json" with { type: "json" };
import { isFile } from "../../mobile/files.ts";

const root = join(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(join(root, file), "utf8");
const files = (pattern: string) =>
	globSync(pattern, { cwd: root, exclude: ["src/tests/**", "src/modules/*/tests/**"] });

/** The schemas' tables that keep a document: a file with a title. */
const tablesIn = (source: string) =>
	[...source.matchAll(/export const (\w+) = tenantTable\(\s*"\w+",\s*\{([\s\S]*?)\n\t\},/g)]
		.filter(([, , columns]) => /\btitle:/.test(columns) && /\bobjectKey:/.test(columns))
		.map(([, name]) => name);

/** The kinds that `source` defines: their name and table. */
const kindsIn = (source: string) =>
	[...source.matchAll(/export const (\w+) = defineDocuments\(\{[\s\S]*?\btable: (\w+),/g)].map(
		([, name, table]) => ({ name, table }),
	);

const sources = files("src/**/*.ts").map((file) => ({ file, source: read(file) }));
const tables = sources
	.filter(({ file }) => /\/schema\/\w+\.ts$|\/server\/schema\.ts$/.test(file))
	.flatMap(({ source }) => tablesIn(source));
const kinds = sources
	.filter(({ file }) => file !== "src/lib/server/files/documents.ts")
	.flatMap(({ source }) => kindsIn(source));

describe("on the server", () => {
	test("each table of documents is kept by one defineDocuments()", () => {
		expect(tables).toEqual(
			expect.arrayContaining(["equipmentDocument", "locationDocument", "orderDocument"]),
		);
		expect(kinds.map(({ table }) => table).toSorted()).toEqual(tables.toSorted());
	});

	test("nothing else writes to one", () => {
		const writes = new RegExp(String.raw`\.(?:insert|update|delete)\((?:${tables.join("|")})\)`);
		expect(
			sources
				.filter(({ file }) => !file.startsWith("src/lib/server/db/seed/"))
				.filter(({ source }) => writes.test(source))
				.map(({ file }) => `${file} (use defineDocuments())`),
		).toEqual([]);
	});

	test("each kind is served by a route and swept by the daily run", () => {
		const routes = files("src/routes/documents/**/+server.ts").map(read).join("\n");
		const daily = read("src/lib/server/jobs/daily.ts");
		for (const { name } of kinds) {
			expect(routes, `a route in src/routes/documents/`).toContain(`${name}.serve(`);
			expect(daily, "src/lib/server/jobs/daily.ts").toContain(`${name}.sweep(`);
		}
	});

	test("their forms take documentSchemas()", () => {
		const own = sources.filter(
			({ file, source }) =>
				file.endsWith(".remote.ts") &&
				/\bMAX_DOCUMENT_TITLE\b|\bequipment_documents_(?:title|file)_required\b/.test(source),
		);
		expect(own.map(({ file }) => file)).toEqual([]);
	});
});

test("on the page they're a <DocumentsCard>", () => {
	const own = files("src/**/*.svelte").filter(
		(file) =>
			file !== "src/lib/components/documents-card.svelte" &&
			/<DocumentField\b|data-documents-card|data-add-document/.test(read(file)),
	);
	expect(own).toEqual([]);
});

describe("in the mobile app", () => {
	/** The server's own routes that the bundled pages don't link to as a file. */
	const others = ["/bug-reports", "/q/[token]"];

	test("every file the portals can link to is one it fetches, and no other", () => {
		// The office's, the developers' and the integrations' aren't in the app.
		const routes = files("src/routes/**/+server.ts")
			.filter((file) => !/^src\/routes\/(?:\((?:app|ops|api)\)|_ops)\//.test(file))
			.map((file) =>
				file
					.replace(/^src\/routes/, "")
					.replace(/\/\+server\.ts$/, "")
					.replace(/\/\([^)]+\)/g, ""),
			)
			.filter((path) => !others.includes(path));
		expect(
			folders.map((folder) => `${folder}[id]`).toSorted(),
			"src/mobile/files.json, by which the app fetches the server's files",
		).toEqual(routes.toSorted());
	});

	test("the native side goes by the same list", () => {
		expect(read("src-tauri/src/backend.rs")).toContain(
			'include_str!("../../src/mobile/files.json")',
		);
	});

	test("a location's document is a file, a page isn't", () => {
		for (const path of ["/documents/3", "/documents/location/12", "/documents/order/12"]) {
			expect(isFile(path), path).toBe(true);
		}
		for (const path of ["/documents/", "/documents/location/", "/documents/x/1", "/photos/1/2"]) {
			expect(isFile(path), path).toBe(false);
		}
	});
});

test("finds a table of documents and its kind", () => {
	expect(
		tablesIn(
			'export const a = tenantTable(\n\t"a",\n\t{\n\t\ttitle: text("title"),\n\t\tobjectKey: text("k"),\n\t},\n);',
		),
	).toEqual(["a"]);
	expect(tablesIn('export const b = tenantTable(\n\t"b",\n\t{\n\t\ttitle: x,\n\t},\n);')).toEqual(
		[],
	);
	expect(kindsIn('export const docs = defineDocuments({\n\ttype: "a",\n\ttable: a,\n});')).toEqual([
		{ name: "docs", table: "a" },
	]);
});
