import {
	and,
	eq,
	getTableColumns,
	getTableName,
	gt,
	is,
	isNull,
	lte,
	max,
	notExists,
	type SQL,
	sql,
} from "drizzle-orm";
import { getTableConfig, SQLiteTable, type SQLiteColumn } from "drizzle-orm/sqlite-core";

import type { Subject } from "#lib/server/activity/index.ts";
import {
	currentTenant,
	idInTenant,
	inTenant,
	type TenantTable,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { isFleeting } from "#lib/server/db/columns.ts";
import {
	isCheckViolation,
	isConstraintViolation,
	isForeignKeyViolation,
	isUniqueViolation,
} from "#lib/server/db/errors.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import * as modules from "#lib/server/db/modules.gen.ts";
import { inList } from "#lib/server/db/parameters.ts";
import * as core from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import type { CapturedRow, Restored } from "./operation.ts";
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
		if (isFleeting(table)) continue;
		for (const link of shape.links) {
			if (link.action !== "cascade" && link.action !== "set null") continue;
			const links = children.get(link.foreignTable) ?? [];
			links.push(link);
			children.set(link.foreignTable, links);
		}
	}
	return { tables, children, fileTables };
}

const { deletion, deletionRow, undoStep } = core;
const { tables, children, fileTables } = schema();
const shapeOf = (table: SQLiteTable) => tables.get(getTableName(table))!;

function match(columns: SQLiteColumn[], values: Values, source = columns) {
	return and(...columns.map((c, i) => sql`${c} = ${values[source[i].name]}`))!;
}

const pick = (columns: SQLiteColumn[], values: Values) =>
	Object.fromEntries(columns.map((c) => [c.name, values[c.name]]));

/**
 * The rows (`found`) that point to one of `parents` through `link`, whose keys go in one parameter.
 * A join, not `(a, b) in (select … from json_each(?))`: where `b` is the table's rowid
 * (`order_signoff`, `order_request`), SQLite 3.45 seeks the covering index with the wrong column
 * for that in an `exists`, and answers that there are no rows.
 */
function pointingTo({ child, columns, foreignColumns }: Link, parents: readonly Values[]) {
	const keys = JSON.stringify(parents.map((values) => foreignColumns.map((c) => values[c.name])));
	const on = columns.map(
		(c, i) => sql`found.${sql.identifier(c.name)} = parent.value ->> ${sql.raw(String(i))}`,
	);
	return sql`from json_each(${keys}) as parent cross join ${child} as found on ${sql.join(on, sql` and `)}`;
}

/** A result has at most 100 columns on Cloudflare. */
const MAX_PROBES = 100;

/**
 * Those of `lookups` that find any row, asked in one statement: a record can have rows in many
 * tables, most of them the optional modules', and has them in few.
 */
async function withRows(tx: Transaction, lookups: readonly { link: Link; from: SQL }[]) {
	const found: { link: Link; from: SQL }[] = [];
	for (let start = 0; start < lookups.length; start += MAX_PROBES) {
		const asked = lookups.slice(start, start + MAX_PROBES);
		const probes = asked.map(
			({ from }, i) => sql`exists (select 1 ${from}) as ${sql.identifier(`p${i}`)}`,
		);
		const [row] = await tx.all<Record<string, number>>(sql`select ${sql.join(probes, sql`, `)}`);
		found.push(...asked.filter((_, i) => row[`p${i}`]));
	}
	return found;
}

/**
 * The row `id` of `table` and all that go or are cleared with it, read a level of the keys at a
 * time, the record's own row first. The same child can hang from several parents: all its parents
 * come before it. Not those of a `fleeting` table, which go for good.
 */
export async function captureRows(tx: Transaction, table: SQLiteTable & TenantTable, id: number) {
	const deleted = new Map<SQLiteTable, Map<string, CapturedRow>>();
	const cleared: CapturedRow[] = [];
	/** Keeps the rows of `of`, and answers those that weren't kept yet. */
	function keep(of: SQLiteTable, found: readonly Values[]) {
		const rows = deleted.get(of) ?? new Map<string, CapturedRow>();
		deleted.set(of, rows);
		return found.filter((values) => {
			const key = JSON.stringify(pick(shapeOf(of).identity, values));
			if (rows.has(key)) return false;
			rows.set(key, { table: getTableName(of), cleared: false, values });
			return true;
		});
	}
	let level = new Map([
		[table as SQLiteTable, keep(table, await readRows(tx, table, idInTenant(table, id)))],
	]);
	while (level.size) {
		const lookups = [...level].flatMap(([parent, rows]) =>
			(children.get(parent) ?? []).map((link) => ({ link, from: pointingTo(link, rows) })),
		);
		const next = new Map<SQLiteTable, Values[]>();
		for (const { link, from } of await withRows(tx, lookups)) {
			const { child, columns, action } = link;
			const rows = await tx.all<Values>(sql`select found.* ${from}`);
			if (action === "set null") {
				const fields = [...shapeOf(child).identity, ...columns];
				for (const row of rows)
					cleared.push({ table: getTableName(child), cleared: true, values: pick(fields, row) });
				continue;
			}
			const added = keep(child, rows);
			if (added.length) next.set(child, [...(next.get(child) ?? []), ...added]);
		}
		level = next;
	}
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

/**
 * Why kept rows can't go back: what they belong to is `gone`, or, if that is itself kept, has to
 * come back `first`; a unique value is `in_use` again; or the table `changed` too much. In an undo's
 * words, with the table's name: the engine has the record's label, and a restore its own words.
 */
export class RestoreConflict extends Refused {
	constructor(
		readonly reason: "gone" | "in_use" | "changed",
		table: string,
		readonly first?: Pick<Subject, "type" | "label">,
	) {
		super(m.common_undo_no_room({ label: table }));
	}
}

/** The kept rows of the table `name` whose `columns` are the `source` columns of `values`. */
const isKept = (name: string, columns: SQLiteColumn[], values: Values, source = columns) =>
	and(
		inTenant(deletionRow),
		eq(deletionRow.tableName, name),
		eq(deletionRow.cleared, false),
		...columns.map((c, i) => sql`${keptValue(c)} = ${values[source[i].name]}`),
	);
const keptValue = (column: SQLiteColumn) =>
	sql`json_extract(${deletionRow.values}, ${`$.${column.name}`})`;

/** Whether `table` has a row for `where`: one of the tenant's, unless it's a table of all tenants. */
async function exists(tx: Transaction, table: SQLiteTable, where: SQL) {
	const { tenant } = shapeOf(table);
	const own = tenant && eq(tenant, currentTenant().organizationId);
	return (await tx.all(sql`select 1 from ${table} where ${and(where, own)} limit 1`)).length > 0;
}

/** The links of a kept row whose target isn't there, each with the deletion that keeps it, if any. */
async function brokenLinks(tx: Transaction, { links }: Shape, values: Values) {
	const broken: { link: Link; keeper?: Pick<Subject, "type" | "label"> & { id: number } }[] = [];
	for (const link of links) {
		const { columns, foreignTable, foreignColumns } = link;
		if (columns.some((c) => values[c.name] == null)) continue;
		if (await exists(tx, foreignTable, match(foreignColumns, values, columns))) continue;
		const [keeper] = await tx
			.select({ id: deletion.id, type: deletion.subjectType, label: deletion.subjectLabel })
			.from(deletionRow)
			.innerJoin(...tenantJoin(deletion, deletionRow.deletionId))
			.where(
				and(
					isKept(getTableName(foreignTable), foreignColumns, values, columns),
					gt(deletion.keptUntil, Temporal.Now.instant()),
				),
			)
			.limit(1);
		broken.push({ link, keeper });
	}
	return broken;
}

/** The columns that empty `link` and nothing else: nullable, and not another link's too. */
const ownColumns = ({ links, tenant }: Shape, link: Link) =>
	link.columns.filter(
		(c) => !c.notNull && c !== tenant && !links.some((l) => l !== link && l.columns.includes(c)),
	);

/**
 * Inserts a kept row as the database would have left it, had it been there when what it links to
 * went. A `part` of the record that would have gone too stays out, whatever else is wrong with it;
 * what hangs from it follows, as parents come first. Other optional links to what's gone come back
 * empty. One the database would have emptied (`set null`) to a record that is itself kept is kept
 * there too, as if that had been deleted last, so it returns with it. Answers the columns it
 * emptied, or `undefined` for a row left out.
 */
async function insert(tx: Transaction, shape: Shape, values: Values, part: boolean) {
	const { table, name, identity } = shape;
	const emptied: SQLiteColumn[] = [];
	try {
		await insertRow(tx, table, values);
		return emptied;
	} catch (error) {
		if (!isConstraintViolation(error)) throw error;
		const broken = await brokenLinks(tx, shape, values);
		if (part && broken.some(({ link, keeper }) => link.action === "cascade" && !keeper)) return;
		if (!isForeignKeyViolation(error)) throw error;
		for (const { link, keeper } of broken) {
			const { columns } = link;
			const waits = link.action === "set null";
			const empty = waits ? columns : keeper ? [] : ownColumns(shape, link);
			if (!empty.length) throw new RestoreConflict("gone", name, keeper);
			emptied.push(...empty);
			if (!keeper) continue;
			const ofKeeper = and(inTenant(deletionRow), eq(deletionRow.deletionId, keeper.id));
			const [{ last }] = await tx
				.select({ last: max(deletionRow.position) })
				.from(deletionRow)
				.where(ofKeeper);
			await tx.insert(deletionRow).values({
				organizationId: currentTenant().organizationId,
				deletionId: keeper.id,
				position: last! + 1,
				tableName: name,
				cleared: true,
				values: pick([...identity, ...columns], values),
			});
		}
	}
	const cleared = Object.fromEntries(emptied.map((c) => [c.name, null]));
	await insertRow(tx, table, { ...values, ...cleared });
	return emptied;
}

/**
 * Links a row that stayed to what's back, unless it has another link by now. If it was deleted
 * itself meanwhile, its kept copy gets the link. It stays without if what it linked to is one of the
 * parts left `out`.
 */
async function reconnect(
	tx: Transaction,
	shape: Shape,
	values: Values,
	out: readonly CapturedRow[],
) {
	const { identity, columns, links, name, table } = shape;
	const fields = columns.filter((c) => !identity.includes(c) && Object.hasOwn(values, c.name));
	const link = links.find(({ action, columns: link }) => {
		return (
			action === "set null" &&
			fields.length === link.length &&
			link.every((c) => fields.includes(c))
		);
	});
	if (!link || identity.some((c) => values[c.name] == null))
		throw new RestoreConflict("changed", name);
	const { foreignTable, foreignColumns } = link;
	if (!(await exists(tx, foreignTable, match(foreignColumns, values, link.columns)))) {
		const leftOut = out.some(
			(row) =>
				row.table === getTableName(foreignTable) &&
				link.columns.every((c, i) => values[c.name] === row.values[foreignColumns[i].name]),
		);
		if (leftOut) return;
		throw new RestoreConflict("changed", name);
	}
	const set = sql.join(
		fields.map((c) => sql`${sql.identifier(c.name)} = ${values[c.name]}`),
		sql`, `,
	);
	const where = and(match(identity, values), ...fields.map((c) => isNull(c)));
	const linked = await tx.all(sql`update ${table} set ${set} where ${where} returning 1`);
	if (linked.length || (await exists(tx, table, match(identity, values)))) return;
	await tx
		.update(deletionRow)
		.set({
			values: sql`json_patch(${deletionRow.values}, ${JSON.stringify(pick(fields, values))})`,
		})
		.where(and(isKept(name, identity, values), ...fields.map((c) => isNull(keptValue(c)))));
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

/**
 * Puts back what `captureRows()` answered, as close as what's gone since allows (`insert()`), or
 * refuses (`RestoreConflict`).
 */
export async function restoreRows(
	tx: Transaction,
	rows: readonly CapturedRow[],
): Promise<Restored> {
	const out: CapturedRow[] = [];
	let emptiedFields: string[] = [];
	for (const [i, row] of rows.entries()) {
		const { table: name, values, cleared } = row;
		const shape = tables.get(name);
		if (!shape || Object.keys(values).some((key) => !shape.columns.some((c) => c.name === key)))
			throw new RestoreConflict("changed", name);
		if (!belongsToTenant(shape, values, rows)) throw new Refused(m.common_undo_unavailable());
		if (
			!cleared &&
			shape.columns.some(
				(c) =>
					c.notNull &&
					(Object.hasOwn(values, c.name) ? values[c.name] === null : c.default === undefined),
			)
		)
			throw new RestoreConflict("changed", name);
		try {
			if (cleared) {
				await reconnect(tx, shape, values, out);
				continue;
			}
			const emptied = await insert(tx, shape, values, i > 0);
			if (!emptied) out.push(row);
			else if (i === 0)
				emptiedFields = Object.entries(getTableColumns(shape.table))
					.filter(([, column]) => emptied.includes(column))
					.map(([field]) => field);
		} catch (error) {
			if (isForeignKeyViolation(error)) throw new RestoreConflict("gone", name);
			if (isUniqueViolation(error)) throw new RestoreConflict("in_use", name);
			if (isCheckViolation(error)) throw new RestoreConflict("changed", name);
			throw error;
		}
	}
	return { leftOut: out.length > 0, emptied: emptiedFields };
}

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
