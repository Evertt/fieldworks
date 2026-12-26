/**
 * A database copied to Cloudflare never gives an id again: the activity log knows a record by its
 * id, so a new order with a deleted one's would show that one's history. The export
 * (`export-database.ts`) and the upload in parts (`upload-database.ts`), run as they are on small
 * libsql files, go into another SQLite database (`importTables()`), as the object's storage.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";

import { afterAll, beforeEach, describe, expect, test } from "vite-plus/test";

import {
	type DatabaseExport,
	type ImportStorage,
	importTables,
} from "../../../../cloudflare/import.ts";

const run = promisify(execFile);
const folder = mkdtempSync(join(tmpdir(), "copied-database-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const schema = `
	create table organization (id text primary key, name text not null);
	create table work_order (
		id integer primary key autoincrement,
		organization_id text not null references organization(id),
		number text not null
	);
	create table quotation (id integer primary key autoincrement, number text not null);
	create table remark (id integer primary key autoincrement, text text not null);
`;

/** The object's storage, as far as the import uses it, on `node:sqlite`. */
function storageOf(db: DatabaseSync): ImportStorage {
	return {
		sql: {
			get databaseSize() {
				return 0;
			},
			exec: (query, ...values) => {
				const rows = db.prepare(query).all(...(values as (string | number | null)[]));
				return { toArray: () => rows as never[], rowsRead: 0, rowsWritten: 0 };
			},
		},
		transactionSync: (work) => {
			db.exec("begin");
			try {
				const result = work();
				db.exec("commit");
				return result;
			} catch (error) {
				db.exec("rollback");
				throw error;
			}
		},
	};
}

let source: string;
let target: DatabaseSync;
let made = 0;

beforeEach(() => {
	// WO-2, the last quotation and so every quotation were deleted; no remark was ever made.
	source = join(folder, `source-${made++}.db`);
	const db = new DatabaseSync(source);
	db.exec(schema);
	db.exec(`
		insert into organization values ('north', 'North');
		insert into work_order (organization_id, number) values ('north', 'WO-1'), ('north', 'WO-2');
		delete from work_order where number = 'WO-2';
		insert into quotation (number) values ('Q-1'), ('Q-2'), ('Q-3');
		delete from quotation;
	`);
	db.close();
	target = new DatabaseSync(":memory:");
	target.exec(schema);
});

/** The id the copy gives a new row of `table`. */
const nextId = (table: string, columns: string, values: string) =>
	target.prepare(`insert into ${table} (${columns}) values (${values}) returning id`).get()!.id;

const newOrder = () => nextId("work_order", "organization_id, number", "'north', 'WO-3'");
const newQuotation = () => nextId("quotation", "number", "'Q-4'");
const newRemark = () => nextId("remark", "text", "'First'");

/** What `export-database.ts` writes of the source. */
async function exported(): Promise<DatabaseExport> {
	const { stdout } = await run(process.execPath, [
		"cloudflare/export-database.ts",
		`file:${source}`,
	]);
	return JSON.parse(stdout) as DatabaseExport;
}

describe("the export in one piece", () => {
	test("a new row's id follows the highest there ever was, also in an emptied table", async () => {
		const { counts } = importTables(storageOf(target), (await exported()).tables);
		expect(counts).toMatchObject({ organization: 1, work_order: 1, quotation: 0, remark: 0 });
		expect(newOrder()).toBe(3);
		expect(newQuotation()).toBe(4);
		expect(newRemark()).toBe(1);
	});

	test("a database that had higher ids itself keeps to those", async () => {
		target.exec(`
			insert into organization values ('old', 'Old');
			insert into work_order (id, organization_id, number) values (40, 'old', 'WO-40');
		`);
		importTables(storageOf(target), (await exported()).tables);
		expect(newOrder()).toBe(41);
		expect(newQuotation()).toBe(4);
	});

	test("an export from before ids were kept still comes in", async () => {
		const { tables } = await exported();
		for (const table of Object.values(tables)) delete table.lastId;
		importTables(storageOf(target), tables);
		expect(newOrder()).toBe(2);
	});
});

test("the upload in parts: the same", async () => {
	const storage = storageOf(target);
	const server = createServer((request, response) => {
		let body = "";
		request.on("data", (chunk: Buffer) => (body += chunk.toString()));
		request.on("end", () => {
			const { tables } = JSON.parse(body) as DatabaseExport;
			importTables(storage, tables, request.url!.endsWith("?append"));
			response.end("{}");
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const { port } = server.address() as { port: number };
		await run(
			process.execPath,
			["cloudflare/upload-database.ts", source, folder, `http://127.0.0.1:${port}`, "--skip-files"],
			{ env: { ...process.env, OPS_TOKEN: "ops" } },
		);
	} finally {
		server.close();
	}
	expect(target.prepare("select number from work_order").all()).toEqual([{ number: "WO-1" }]);
	expect(newOrder()).toBe(3);
	expect(newQuotation()).toBe(4);
	expect(newRemark()).toBe(1);
});
