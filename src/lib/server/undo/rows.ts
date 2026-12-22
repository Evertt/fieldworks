import { and, eq, getTableName, is, isNull, lte, notExists, sql } from "drizzle-orm";
import { getTableConfig, SQLiteTable, type SQLiteColumn } from "drizzle-orm/sqlite-core";

import { currentTenant, idInTenant, inTenant, type TenantTable } from "#lib/server/auth/index.ts";
import { isForeignKeyViolation, isUniqueViolation } from "#lib/server/db/errors.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import * as modules from "#lib/server/db/modules.gen.ts";
import { inList } from "#lib/server/db/parameters.ts";
import * as core from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import type { CapturedRow } from "./operation.ts";
import { insertRow, readRows } from "./values.ts";

type Values = CapturedRow["values"];
function describe(table: SQLiteTable) {
	const { name, columns, primaryKeys, foreignKeys } = getTableConfig(table);
	const primary = primaryKeys[0]?.columns ?? columns.filter((c) => c.primary);
	const tenant = columns.find((c) => c.name === "organization_id");
	const identity = tenant && !primary.includes(tenant) ? [...primary, tenant] : primary;
	const links = foreignKeys.map((fk) => ({ ...fk.reference(), action: fk.onDelete, child: table }));
	return { table, name, columns, identity, tenant, links };
}

type Shape = ReturnType<typeof describe>;
type Link = Shape["links"][number];

function schema() {
	const tables = new Map<string, Shape>();
	const children = new Map<SQLiteTable, Link[]>();
	const fileTables: string[] = [];
	for (const table of Object.values({ ...core, ...modules })) {
		if (!is(table, SQLiteTable)) continue;
		const shape = describe(table);
		tables.set(shape.name, shape);
		if (shape.columns.some((c) => c.name === "object_key")) fileTables.push(shape.name);
		for (const link of shape.links) {
			if (link.action !== "cascade" && link.action !== "set null") continue;
			const links = children.get(link.foreignTable) ?? [];
			links.push(link);
			children.set(link.foreignTable, links);
		}
	}
	return { tables, children, fileTables };
}

const { tables, children, fileTables } = schema();
const shapeOf = (table: SQLiteTable) => tables.get(getTableName(table))!;

function match(columns: SQLiteColumn[], values: Values, source = columns) {
	return and(...columns.map((c, i) => sql`${c} = ${values[source[i].name]}`))!;
}

const pick = (columns: SQLiteColumn[], values: Values) =>
	Object.fromEntries(columns.map((c) => [c.name, values[c.name]]));

/** The same child can hang from several parents. Finish all its parents before inserting it. */
export async function captureRows(tx: Transaction, table: SQLiteTable & TenantTable, id: number) {
	const deleted = new Map<SQLiteTable, Map<string, CapturedRow>>();
	const cleared: CapturedRow[] = [];
	async function visit(parent: SQLiteTable, values: Values) {
		const rows = deleted.get(parent) ?? new Map<string, CapturedRow>();
		const key = JSON.stringify(pick(shapeOf(parent).identity, values));
		if (rows.has(key)) return;
		rows.set(key, { table: getTableName(parent), cleared: false, values });
		deleted.set(parent, rows);
		for (const { child, columns, foreignColumns, action } of children.get(parent) ?? []) {
			const where = match(columns, values, foreignColumns);
			for (const row of await readRows(tx, child, where)) {
				if (action === "set null") {
					cleared.push({
						table: getTableName(child),
						cleared: true,
						values: pick([...shapeOf(child).identity, ...columns], row),
					});
				} else await visit(child, row);
			}
		}
	}
	for (const row of await readRows(tx, table, idInTenant(table, id))) await visit(table, row);
	const result: CapturedRow[] = [];
	function append(parent: SQLiteTable) {
		const rows = deleted.get(parent);
		if (!rows) return;
		deleted.delete(parent);
		for (const link of shapeOf(parent).links) append(link.foreignTable);
		result.push(...rows.values());
	}
	for (const parent of deleted.keys()) append(parent);
	return result.concat(cleared);
}

function noRoom(label: string) {
	return new Refused(m.common_undo_no_room({ label }));
}

async function reconnect(tx: Transaction, shape: Shape, values: Values) {
	const { identity, columns, links, name, table } = shape;
	const fields = columns.filter((c) => !identity.includes(c) && Object.hasOwn(values, c.name));
	const known = links.some(({ action, columns: link }) => {
		return (
			action === "set null" &&
			fields.length === link.length &&
			link.every((c) => fields.includes(c))
		);
	});
	if (!known || identity.some((c) => values[c.name] == null)) throw noRoom(name);
	const set = sql.join(
		fields.map((c) => sql`${sql.identifier(c.name)} = ${values[c.name]}`),
		sql`, `,
	);
	const where = and(match(identity, values), ...fields.map((c) => isNull(c)));
	await tx.run(sql`update ${table} set ${set} where ${where}`);
}

// A join without organization_id (contract coverage) belongs to its captured parent.
function belongsToTenant(shape: Shape, values: Values, rows: readonly CapturedRow[]) {
	const { organizationId } = currentTenant();
	if (shape.tenant) return values[shape.tenant.name] === organizationId;
	return shape.links.some(({ action, foreignTable, columns, foreignColumns }) => {
		if (action !== "cascade") return false;
		return rows.some(
			(parent) =>
				!parent.cleared &&
				parent.table === getTableName(foreignTable) &&
				parent.values.organization_id === organizationId &&
				columns.every((c, i) => values[c.name] === parent.values[foreignColumns[i].name]),
		);
	});
}

/** The engine has the record's label. A direct restore can only name its table. */
export class RestoreConflict extends Refused {}

export async function restoreRows(tx: Transaction, rows: readonly CapturedRow[]) {
	for (const { table: name, values, cleared } of rows) {
		const shape = tables.get(name);
		if (!shape || Object.keys(values).some((key) => !shape.columns.some((c) => c.name === key)))
			throw noRoom(name);
		if (!belongsToTenant(shape, values, rows)) throw new Refused(m.common_undo_unavailable());
		if (
			!cleared &&
			shape.columns.some(
				(c) =>
					c.notNull &&
					(Object.hasOwn(values, c.name) ? values[c.name] === null : c.default === undefined),
			)
		)
			throw noRoom(name);
		try {
			if (cleared) await reconnect(tx, shape, values);
			else await insertRow(tx, shape.table, values);
		} catch (error) {
			if (isForeignKeyViolation(error) || isUniqueViolation(error))
				throw new RestoreConflict(m.common_undo_no_room({ label: name }));
			throw error;
		}
	}
}

const { deletion, deletionRow, undoStep } = core;

export async function heldKeys(tx: Transaction, keys: readonly string[]) {
	const key = sql<string>`json_extract(${deletionRow.values}, '$.object_key')`;
	const found = await tx
		.selectDistinct({ key })
		.from(deletionRow)
		.where(
			and(inTenant(deletionRow), inList(deletionRow.tableName, fileTables), inList(key, keys)),
		);
	return found.map((row) => row.key);
}

export async function deleteOldDeletions(tx: Transaction, now: Temporal.Instant) {
	const steps = tx
		.select({ id: undoStep.id })
		.from(undoStep)
		.where(and(inTenant(undoStep), eq(undoStep.deletionId, deletion.id)));
	const removed = await tx
		.delete(deletion)
		.where(and(inTenant(deletion), lte(deletion.keptUntil, now), notExists(steps)))
		.returning({ id: deletion.id });
	return removed.length;
}
