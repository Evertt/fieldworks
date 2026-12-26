import { getTableName, is, and, eq } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { expect } from "vite-plus/test";

import type { UndoOffer } from "#lib/activity/undo.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { isFleeting } from "#lib/server/db/columns.ts";
import { db } from "#lib/server/db/index.ts";
import * as modules from "#lib/server/db/modules.gen.ts";
import * as core from "#lib/server/db/schema.ts";
import { recordDelete } from "#lib/server/records.ts";
import type { CapturedRow } from "#lib/server/undo/operation.ts";
import { restoreDeletion } from "#lib/server/undo/restore.ts";
import { undoToken } from "#lib/server/undo/undo.ts";
import { rows, value } from "#unit/lib/server/harness/index.ts";

export async function tenantDump(
	organizationId: string,
	{ except = [] }: { except?: string[] } = {},
) {
	const skip = new Set([
		"user",
		"session",
		"account",
		"verification",
		"activity",
		"undo_step",
		"deletion",
		"deletion_row",
		...except,
	]);
	const dump: Record<string, unknown[]> = {};
	for (const table of Object.values({ ...core, ...modules })) {
		if (!is(table, SQLiteTable)) continue;
		const { name, columns, primaryKeys } = getTableConfig(table);
		if (skip.has(name)) continue;
		const key = primaryKeys[0]?.columns ?? columns.filter((c) => c.primary);
		const where = columns.some((c) => c.name === "organization_id")
			? "organization_id = ?"
			: name === "contract_equipment"
				? "contract_id in (select id from contract where organization_id = ?)"
				: name === "organization"
					? "id = ?"
					: undefined;
		if (!where) throw new Error(`tenantDump needs a tenant scope for ${name}`);
		dump[name] = await rows(
			`select * from "${name}" where ${where} order by ${key.map((c) => `"${c.name}"`).join(",")}`,
			[organizationId],
		);
	}
	return dump;
}

export function checkClosure(root: SQLiteTable, captured: CapturedRow[]) {
	const keys = Object.values({ ...core, ...modules })
		.filter((t) => is(t, SQLiteTable))
		.filter((t) => !isFleeting(t))
		.flatMap((table) => getTableConfig(table).foreignKeys)
		.filter((fk) => fk.onDelete === "cascade" || fk.onDelete === "set null");
	const byTable = Map.groupBy(captured, (row) => row.table);
	const cascade = new Set([root]);
	const names = new Set([getTableName(root)]);
	for (const parent of cascade) {
		const parents = byTable.get(getTableName(parent))?.filter((row) => !row.cleared) ?? [];
		for (const fk of keys) {
			const { foreignTable, columns, foreignColumns } = fk.reference();
			if (foreignTable !== parent) continue;
			if (fk.onDelete === "cascade") cascade.add(fk.table);
			const name = getTableName(fk.table);
			names.add(name);

			const children =
				byTable.get(name)?.filter((row) => row.cleared === (fk.onDelete === "set null")) ?? [];
			const matches = (child: CapturedRow, target: CapturedRow) =>
				columns.every(
					(column, i) =>
						child.values[column.name] != null &&
						child.values[column.name] === target.values[foreignColumns[i].name],
				);
			expect
				.soft(
					children.some((child) => parents.some((target) => matches(child, target))),
					fk.getName(),
				)
				.toBe(true);
		}
	}
	return names;
}

/** The deletion that keeps the record. */
export const keptOf = (type: string, id: number) =>
	value<number>("select id from deletion where subject_type=? and subject_id=?", [type, id]);

/** Deletes the record twice: Undo puts it back whole, and so does a restore. */
export async function checkRemoval(
	org: string,
	table: SQLiteTable,
	id: number,
	remove: () => Promise<{ status: number; data?: { undo?: UndoOffer } }>,
) {
	const before = await tenantDump(org);
	const answer = await remove();
	expect(answer).toMatchObject({ status: 200, data: { undo: { records: 1 } } });
	const { token } = answer.data!.undo!;
	const { deletionRow, undoStep } = core;
	const captured = await db
		.select({
			table: deletionRow.tableName,
			cleared: deletionRow.cleared,
			values: deletionRow.values,
		})
		.from(deletionRow)
		.innerJoin(undoStep, and(inTenant(undoStep), eq(undoStep.deletionId, deletionRow.deletionId)))
		.where(and(inTenant(deletionRow), eq(undoStep.token, token)));
	const names = checkClosure(table, captured);
	expect(new Set(captured.map((r) => r.table))).toEqual(names);
	expect(
		await rows(`select id from "${getTableName(table)}" where organization_id=? and id=?`, [
			org,
			id,
		]),
	).toEqual([]);
	const after = await tenantDump(org);
	for (const name of names) expect(after[name], name).not.toEqual(before[name]);
	expect(await undoToken(token, [recordDelete])).toMatchObject({ done: 1 });
	expect(await tenantDump(org)).toEqual(before);
	expect(await remove()).toMatchObject({ status: 200 });
	const kept = await value<number>("select max(id) from deletion where organization_id=?", [org]);
	expect(await restoreDeletion(kept, [recordDelete])).toMatchObject({
		subject: { id },
		leftOut: false,
	});
	expect(await tenantDump(org)).toEqual(before);
}
