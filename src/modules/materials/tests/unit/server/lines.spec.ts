import { rmSync } from "node:fs";

import { afterAll, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import type { Subject } from "#lib/server/activity/index.ts";
import type { Tenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { recordOrderLines } from "#modules/materials/server/lines.ts";

const locals: { user?: { id: string; name: string }; tenant?: Tenant } = {};

vi.mock("$app/server", () => ({ getRequestEvent: () => ({ locals }) }));
// Edit checks read the log through the access registry, which loads every module.
vi.mock("#lib/server/activity/version.ts", () => ({
	editVersion: vi.fn(),
	refuseIfChanged: vi.fn(),
}));

// A temporary database with just the tables the lines' log touches, instead of the app's. Not an
// in-memory one: libsql gives a transaction a connection of its own, which wouldn't see it.
const folder = await vi.hoisted(async () => {
	const [fs, os, path] = await Promise.all([
		import("node:fs"),
		import("node:os"),
		import("node:path"),
	]);
	return fs.mkdtempSync(path.join(os.tmpdir(), "lines-spec-"));
});
vi.mock("#lib/server/db/index.ts", async () => {
	const path = await import("node:path");
	const { createClient } = await import("@libsql/client");
	const { drizzle } = await import("drizzle-orm/libsql");
	const schema = await import("#lib/server/db/schema.ts");
	const client = createClient({ url: `file:${path.join(folder, "test.db")}` });
	await client.executeMultiple(`
		create table material (
			id integer primary key, organization_id text not null, sku text not null,
			name text not null, unit text not null, unit_price integer not null, stock real not null
		);
		create table activity (
			id integer primary key, organization_id text not null, user_id text,
			user_name text not null, action text not null, subject_type text not null,
			subject_id text not null, subject_label text not null, parent_type text, parent_id text,
			parent_label text, changes text, note text, undone_at integer,
			created_at integer not null default (unixepoch())
		);
	`);
	return { db: drizzle(client, { schema }) };
});

afterAll(() => {
	db.$client.close();
	rmSync(folder, { recursive: true, force: true });
});

const tenant: Tenant = {
	organizationId: "north",
	name: "north",
	slug: "north",
	roles: ["member"],
	modules: ["materials"],
};

/** Runs `work` in a transaction, like the app does. */
const inTransaction = <T>(work: (tx: Transaction) => Promise<T>) =>
	db.transaction((tx) => work(tx as unknown as Transaction));

/** The log as stored, oldest first. */
async function log() {
	const { rows } = await db.$client.execute(
		"select action, subject_type, subject_id, subject_label, parent_type, parent_id, parent_label, changes from activity order by id",
	);
	return (rows as unknown as Record<string, unknown>[]).map((row): Record<string, unknown> => ({
		...row,
		changes: typeof row.changes === "string" ? JSON.parse(row.changes) : row.changes,
	}));
}

beforeEach(async () => {
	Object.assign(locals, { user: { id: "u1", name: "Avery Admin" }, tenant });
	await db.$client.executeMultiple(`
		delete from activity;
		delete from material;
		insert into material values (1, 'north', 'MAT-0001', 'Copper pipe', 'm', 900, 10);
		insert into material values (2, 'north', 'MAT-0002', 'Ball valve', 'pcs', 1800, 5);
		insert into material values (3, 'south', 'MAT-0001', 'Gasket', 'pcs', 100, 5);
	`);
});

describe("recordOrderLines", () => {
	const order: Subject = { type: "order", id: 5, label: "ORD-2026-00005" };

	test("logs added, removed and changed materials against the order", async () => {
		await inTransaction((tx) =>
			recordOrderLines(
				tx,
				order,
				[
					{ materialId: 1, quantity: 2 },
					{ materialId: 2, quantity: 1 },
				],
				[
					// Two lines of the same material count together.
					{ materialId: 1, quantity: 1.5 },
					{ materialId: 1, quantity: 1 },
					{ materialId: 3, quantity: 4 },
				],
			),
		);
		const entries = (await log()).map((row) => ({
			action: row.action,
			subject: `${String(row.subject_type)}:${String(row.subject_id)}:${String(row.subject_label)}`,
			parent: `${String(row.parent_type)}:${String(row.parent_id)}:${String(row.parent_label)}`,
			changes: row.changes,
		}));
		expect(entries).toEqual([
			{
				action: "updated",
				subject: "order_line:1:Copper pipe",
				parent: "order:5:ORD-2026-00005",
				changes: { quantity: [2, 2.5] },
			},
			{
				action: "deleted",
				subject: "order_line:2:Ball valve",
				parent: "order:5:ORD-2026-00005",
				changes: { quantity: [1, null] },
			},
			// Another tenant's material isn't named.
			{
				action: "created",
				subject: "order_line:3:#3",
				parent: "order:5:ORD-2026-00005",
				changes: { quantity: [null, 4] },
			},
		]);
	});

	test("logs nothing when the lines stay the same", async () => {
		const lines = [
			{ materialId: 1, quantity: 1 },
			{ materialId: 2, quantity: 1 },
			{ materialId: 1, quantity: 1 },
		];
		await inTransaction((tx) => recordOrderLines(tx, order, lines, [...lines]));
		expect(await log()).toEqual([]);
	});

	test("logs lines split or put in another order as one entry, besides changed quantities", async () => {
		const [pipe, half] = [2, 1].map((quantity) => ({ materialId: 1, quantity }));
		const valve = { materialId: 2, quantity: 1 };
		const named = (line: { materialId: number; quantity: number }) => ({
			id: line.materialId,
			material: line.materialId === 1 ? "Copper pipe" : "Ball valve",
			quantity: line.quantity,
		});
		await inTransaction((tx) => recordOrderLines(tx, order, [pipe], [half, half]));
		await inTransaction((tx) => recordOrderLines(tx, order, [half, valve], [valve, half]));
		// The gasket is new, and the pipe split.
		await inTransaction((tx) =>
			recordOrderLines(tx, order, [pipe], [half, { materialId: 3, quantity: 4 }, half]),
		);
		expect((await log()).map((row) => [row.action, row.subject_label, row.changes])).toEqual([
			["updated", "Copper pipe", { lines: [[named(pipe)], [named(half), named(half)]] }],
			["updated", "Ball valve", { lines: [[half, valve].map(named), [valve, half].map(named)] }],
			["created", "#3", { quantity: [null, 4] }],
			["updated", "Copper pipe", { lines: [[named(pipe)], [named(half), named(half)]] }],
		]);
	});

	test("logs two materials of the same name trading places", async () => {
		await db.$client.execute(
			"insert into material values (4, 'north', 'MAT-0004', 'Ball valve', 'pcs', 1900, 5)",
		);
		const lines = [2, 4].map((materialId) => ({ materialId, quantity: 1 }));
		await inTransaction((tx) => recordOrderLines(tx, order, lines, lines.toReversed()));
		const valves = lines.map((line) => ({
			id: line.materialId,
			material: "Ball valve",
			quantity: 1,
		}));
		expect((await log()).map((row) => row.changes)).toEqual([
			{ lines: [valves, valves.toReversed()] },
		]);
	});
});
