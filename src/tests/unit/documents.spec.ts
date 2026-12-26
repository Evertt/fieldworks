/**
 * A record's documents are kept one way (`docs/agents/kit.md`, "Server code"): on the server with
 * `defineDocuments()`, in its forms with `documentSchemas()`, on the page with `<DocumentsCard>`.
 * These specs refuse a hand-written one, and a kind that's only half there: one without a route or a
 * daily sweep, or whose files the mobile app doesn't know, where a link to one would do nothing.
 */
import { globSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { describe, expect, test } from "vite-plus/test";

import fileRoutes from "../../mobile/files.json" with { type: "json" };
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

/** The kind that the route `file` serves, if that's all it does. */
function servedBy(file: string, source: string) {
	if (!file.endsWith("/[id]/+server.ts")) return undefined;
	const exported = [...source.matchAll(/^export\b.*$/gm)].map(([line]) => line);
	const [, name] =
		/^export const GET: RequestHandler = \(\{ params \}\) => (\w+)\.serve\(params\.id!\);$/.exec(
			exported.length === 1 ? exported[0] : "",
		) ?? [];
	return name;
}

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

	test("every file under /documents/, which the guard in hooks.server.ts lets through, only serves a kind", () => {
		const served = files("src/routes/documents/**/*.*").map((file) => ({
			file,
			kind: servedBy(file, read(file)),
		}));
		expect(
			served.filter(({ kind }) => !kind).map(({ file }) => file),
			"only a +server.ts with GET = ({ params }) => <kind>.serve(params.id!)",
		).toEqual([]);
		expect(served.map(({ kind }) => String(kind)).toSorted()).toEqual(
			kinds.map(({ name }) => name).toSorted(),
		);
	});

	test("each kind is swept by the daily run", () => {
		const daily = read("src/lib/server/jobs/daily.ts");
		for (const { name } of kinds) expect(daily).toContain(`${name}.sweep(`);
	});

	test("each kind's forms take documentSchemas(), on a <DocumentsCard> beside them", () => {
		for (const { name } of kinds) {
			const remotes = sources.filter(
				({ file, source }) => file.endsWith(".remote.ts") && source.includes(`${name}.add(`),
			);
			expect(remotes, `the remote file of ${name}`).toHaveLength(1);
			const [{ file, source }] = remotes;
			expect(source, file).toContain("documentSchemas(");
			const cards = files(`${dirname(file)}/*.svelte`).filter((card) =>
				read(card).includes("<DocumentsCard"),
			);
			expect(cards, `the card of ${name}`).toHaveLength(1);
		}
	});

	test("no other form has a document's title or file", () => {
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
	const others = ["/bug-reports", "/notifications/[id]", "/q/[token]"];

	test("every file the app's pages can link to is one it fetches, and no other", () => {
		// The developers' and the integrations' aren't in the app.
		const routes = files("src/routes/**/+server.ts")
			.filter((file) => !/^src\/routes\/(?:\((?:ops|api)\)|_ops)\//.test(file))
			.map((file) =>
				file
					.replace(/^src\/routes/, "")
					.replace(/\/\+server\.ts$/, "")
					.replace(/\/\([^)]+\)/g, ""),
			)
			.filter((path) => !others.includes(path));
		expect(
			fileRoutes.toSorted(),
			"src/mobile/files.json, by which the app fetches the server's files",
		).toEqual(routes.toSorted());
	});

	test("the native side goes by the same list", () => {
		expect(read("src-tauri/src/backend.rs")).toContain(
			'include_str!("../../src/mobile/files.json")',
		);
	});

	test("a document, a photo and a PDF are files, a page or anything under one isn't", () => {
		for (const path of [
			"/documents/3",
			"/documents/location/12",
			"/documents/order/12",
			"/photos/7",
			"/invoices/2026-0012/pdf",
			"/invoices/credit-notes/C-3/pdf",
			"/partners/photos/3/0",
		]) {
			expect(isFile(path), path).toBe(true);
		}
		for (const path of [
			"/documents/",
			"/documents/location/",
			"/documents/x/1",
			"/photos/1/2",
			"/photos/abc",
			"/documents/location",
			"/invoices/2026-0012",
			"/invoices/2026-0012/pdf/x",
			"/invoices/../pdf",
			"/invoices/%2e%2e/pdf",
			"/x/invoices/1/pdf",
		]) {
			expect(isFile(path), path).toBe(false);
		}
	});
});

test("finds what a route serves, and nothing in one that does more", () => {
	const get = "export const GET: RequestHandler = ({ params }) => unitDocuments.serve(params.id!);";
	expect(servedBy("src/routes/documents/[id]/+server.ts", get)).toBe("unitDocuments");
	expect(servedBy("src/routes/documents/[id]/+page.svelte", get)).toBeUndefined();
	const post = `${get}\nexport const POST: RequestHandler = () => new Response();`;
	expect(servedBy("src/routes/documents/x/[id]/+server.ts", post)).toBeUndefined();
	const own = "export const GET: RequestHandler = ({ params }) => fileOf(params.id!);";
	expect(servedBy("src/routes/documents/export/[id]/+server.ts", own)).toBeUndefined();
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
