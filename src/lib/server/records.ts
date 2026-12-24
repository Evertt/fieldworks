/**
 * The record toolkit: what every section does with its records the same way, so it's written once.
 *
 * - `orNotFound(row, message)`: a row, or a 404; `byKey()` for a batch query's rows. A record
 *   looked up by its key from the URL has its own lookup (`lookupBy()`) in its domain's barrel,
 *   with core's message: `unitBySerial()`
 *   (`#lib/equipment/server/index.ts`), `customerByCode()` (`#lib/customers/server/index.ts`) and
 *   `orderByNumber()` (`#lib/orders/server/index.ts`).
 * - `saveAndLog()` saves a tenant record and logs its changes.
 * - `deleteAndLog()` deletes a record and logs it; `defineRemoval()` makes a section's
 *   `removeX(id)`: find it or 404, refuse while something still needs it, delete and log, keeping
 *   its rows aside for Undo.
 * - `nextPosition()`, `reorder()` and `nameTaken()` for the lists a tenant keeps in its own order
 *   with unique names (categories, locations, zones, components, …); `moveSchema`
 *   (`#lib/schema.ts`) is the form that moves one.
 *
 * Refusals are thrown as a `Refused` (`./refused.ts`).
 */
import { error } from "@sveltejs/kit";
import { and, eq, getTableColumns, ne, type SQL, sql } from "drizzle-orm";
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types";
import type { SelectedFields, SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";

import { moved } from "#lib/ordering.ts";
import type { MoveDirection } from "#lib/schema.ts";

import { type LoggedSubjects, recordActivity, type Subject } from "./activity/index.ts";
import { refuseIfChanged } from "./activity/version.ts";
import { currentTenant, idInTenant, inTenant, type TenantTable } from "./auth/session.ts";
import { refuseIfReferenced } from "./db/errors.ts";
import { db, type Runner, type Transaction } from "./db/index.ts";
import { Refused } from "./refused.ts";
import type { Operation } from "./undo/operation.ts";
import { captureRows, restoreRows } from "./undo/rows.ts";
import { type Ran, type RunOptions, runOperation } from "./undo/run.ts";

/**
 * `row`, or a 404 with `message` when there's none: `orNotFound(await tx.query.x.findFirst(…),
 * m.x_not_found())`. Given a select's rows, the first: `orNotFound(await db.select(…)…, …)`.
 */
export function orNotFound<T>(rows: readonly T[], message: string): T;
export function orNotFound<T>(row: T | null | undefined, message: string): T;
export function orNotFound<T>(found: T | readonly T[] | null | undefined, message: string): T {
	const row = Array.isArray(found) ? (found as readonly T[])[0] : (found as T | null | undefined);
	if (row === null || row === undefined) error(404, message);
	return row;
}

/**
 * A batch query's finder: the row of `rows` whose key (`keyOf`) is `key`, or a 404 for it
 * (`notFound`, with the key as the URL had it, `shown`). The rows are those of the keys asked for,
 * loaded in one query; their extras (counts, prices) are the caller's.
 *
 * ```ts
 * const find = byKey(found, (one) => one.code, (code) => m.customers_code_not_found({ code }));
 * return (code: string) => ({ customer: find(code), … });
 * ```
 */
export function byKey<Row, Key>(
	rows: readonly Row[],
	keyOf: (row: Row) => Key,
	notFound: (shown: string) => string,
): (key: Key, shown?: string) => Row {
	const byKey = new Map(rows.map((row) => [keyOf(row), row]));
	return (key, shown = String(key)) => orNotFound(byKey.get(key), notFound(shown));
}

/**
 * The ways to look up a record by its key; `lookupBy()` makes one. With `fields` (the default ones
 * otherwise) in `runner`, or, for a query that joins more to it, with `query`, which gets the
 * record's condition (`where`) and answers its rows.
 */
interface Lookup<Default extends SelectedFields> {
	/** For upserts where absence is expected. */
	where: (key: string) => SQL;
	(key: string): Promise<SelectResultFields<Default>>;
	<F extends SelectedFields>(
		key: string,
		fields: F,
		runner?: Runner,
	): Promise<SelectResultFields<F>>;
	<Row>(key: string, query: (where: SQL) => PromiseLike<Row[]>): Promise<Row>;
}

/**
 * A lookup of the tenant's records of `table` by `key`, the column of their page's URL (a unit's
 * serial number): it finds one or refuses with a 404 (`notFound`). The domains' barrels hold them,
 * so a module's card refuses with core's message too: `unitBySerial()`, `customerByCode()` and
 * `orderByNumber()`.
 *
 * ```ts
 * const { id } = await unitBySerial(serialNumber);
 * const unit = await unitBySerial(serialNumber, { id: equipment.id, name: equipment.name }, tx);
 * const unit = await unitBySerial(serialNumber, (where) =>
 * 	db.select({ …, category: equipmentCategory.name }).from(equipment).innerJoin(…).where(where));
 * ```
 */
export function lookupBy<Default extends SelectedFields>(
	table: SQLiteTable & { organizationId: SQLiteColumn },
	key: SQLiteColumn,
	defaults: Default,
	notFound: (key: string) => string,
): Lookup<Default> {
	const condition = (value: string) => and(eq(key, value), inTenant(table))!;
	return Object.assign(
		async (
			value: string,
			shape: SelectedFields | ((where: SQL) => PromiseLike<unknown[]>) = defaults,
			runner: Runner = db,
		) => {
			const where = condition(value);
			const [row] =
				typeof shape === "function"
					? await shape(where)
					: await runner.select(shape).from(table).where(where);
			return orNotFound(row, notFound(value));
		},
		{ where: condition },
	) as Lookup<Default>;
}

/**
 * Save in the caller's transaction. Pass the tenant row read in that transaction for an
 * update and the version the editor saw (zero before the first entry). An import reads
 * and applies its changes together, without an intervening edit form.
 */
export async function saveAndLog<T extends SQLiteTable & { organizationId: SQLiteColumn }>(
	tx: Transaction,
	table: T,
	{
		before,
		values,
		type,
		label,
		parent,
		version,
		note,
		after = values,
		key,
	}: {
		before?: object | null;
		values: Partial<T["$inferInsert"]>;
		type: Subject["type"];
		label: string;
		parent?: Subject | null;
		version: number | undefined | "import";
		note?: string;
		/** When the form also replaces child rows, include those in the comparison. */
		after?: object;
		/** A record keyed by its owner instead of an auto-incrementing id. */
		key?: { column: SQLiteColumn; id: number };
	},
): Promise<number> {
	const target: SQLiteTable & { organizationId: SQLiteColumn } = table;
	const column = key?.column ?? getTableColumns(target).id;
	const write = async () => {
		if (!before)
			return tx
				.insert(target)
				.values({ ...values, organizationId: currentTenant().organizationId })
				.returning({ id: column });
		const id = key?.id ?? ("id" in before ? before.id : undefined);
		if (typeof id !== "number") throw new Error("Missing record id");
		if (version !== "import") await refuseIfChanged(tx, { type, id }, version ?? 0);
		return tx
			.update(target)
			.set(values)
			.where(and(inTenant(table), eq(column, id)))
			.returning({ id: column });
	};
	const [saved] = await write();
	const id = Number(saved.id);
	await recordActivity(tx, {
		action: before ? "updated" : "created",
		subject: { type, id, label },
		parent,
		before,
		after: before ? after : undefined,
		note,
	});
	return id;
}

/** A deletion: the record (`subject`, by its id) and how it's logged and refused. */
interface Deleting extends LoggedSubjects {
	/** The transaction it's part of; otherwise it makes its own. */
	tx?: Transaction;
	note?: string | null;
	/**
	 * The refusal when rows still refer to it (the database's foreign keys say so), also of optional
	 * modules the section doesn't know about. Without it, that's an error.
	 */
	referenced?: string;
}

/**
 * Deletes the tenant's record `subject.id` of `table` and logs it (`"deleted"`, against `parent`
 * too), in `tx` or a transaction of its own:
 * `await deleteAndLog(equipmentLocation, { tx, ...subjects(location, owner) })`. The checks before
 * it differ per section (counts of orders, a material in use), so they stay with the caller, or in
 * `defineRemoval()`'s `blockers`.
 */
export function deleteAndLog(
	table: SQLiteTable & TenantTable,
	{ tx, subject, parent, note, referenced }: Deleting,
): Promise<void> {
	const run = async (runner: Transaction) => {
		await runner.delete(table).where(idInTenant(table, subject.id));
		await recordActivity(runner, { action: "deleted", subject, parent, note });
	};
	const write = () => (tx ? run(tx) : db.transaction(run));
	return referenced === undefined ? write() : refuseIfReferenced(write, referenced);
}

/** A section's rule for removing its records; see `defineRemoval()`. */
interface Removal<Row extends { id: number }> {
	table: SQLiteTable & TenantTable;
	/** The tenant's record `id` with what the rest needs, or none (a 404 with `notFound`). */
	find: (tx: Transaction, id: number) => Promise<Row | undefined>;
	notFound: () => string;
	subject: (row: Row) => Subject;
	/**
	 * Why it can't go, if something still needs it (orders, units, …): the refusal's message, or
	 * none. Asked in the deletion's transaction.
	 */
	blockers?: (row: Row, tx: Transaction) => Promise<string | undefined>;
	/**
	 * What goes with it first, e.g. a contract's coverage: only what the delete would take along
	 * anyway, since the rows an undo puts back are copied before this.
	 */
	before?: (row: Row, tx: Transaction) => Promise<void>;
	/**
	 * The refusal when other rows (also optional modules') still refer to it; none for a record
	 * nothing refers to.
	 */
	referenced?: () => string;
}

/**
 * What `defineRemoval()` answers. It runs as an operation (`#lib/server/undo/run.ts`) with an offer
 * to undo it: in a bulk action's `batch`, or, with `required`, only if it can be undone.
 */
export type Remove = (id: number, options?: RunOptions) => Promise<Ran>;

/** Puts back what any removal kept. Registered once; each removal brings its own `apply`. */
export const recordDelete: Pick<Operation, "name" | "undo"> = {
	name: "record.delete",
	undo: (tx, { rows }) => restoreRows(tx, rows),
};

/**
 * A section's `removeX(id)`, which its page's delete and the list's bulk delete share: finds the
 * tenant's record (a 404 if there's none), refuses (`Refused`) while `blockers` name something that
 * still needs it, then copies the rows that go with it aside (`captureRows()`), deletes and logs it
 * (`deleteAndLog()`), all in one transaction. The files its rows name stay in their store, for an
 * undo: the daily sweep deletes them once the kept rows are gone.
 *
 * ```ts
 * export const removeEngineer = defineRemoval({
 * 	table: engineer,
 * 	find: (tx, id) => tx.query.engineer.findFirst({ where: idInTenant(engineer, id) }),
 * 	notFound: m.engineers_not_found,
 * 	subject: (found) => ({ type: "engineer", id: found.id, label: found.name }),
 * 	blockers: async (found, tx) => …,
 * 	referenced: m.engineers_delete_referenced,
 * });
 * ```
 */
export function defineRemoval<Row extends { id: number }>(rule: Removal<Row>): Remove {
	// Module registration also builds removals while the access registry is loading.
	const apply: Operation<{ id: number }, Record<string, never>>["apply"] = async (tx, { id }) => {
		const row = orNotFound(await rule.find(tx, id), rule.notFound());
		const blocked = await rule.blockers?.(row, tx);
		if (blocked) throw new Refused(blocked);
		const rows = await captureRows(tx, rule.table, row.id);
		await rule.before?.(row, tx);
		const subject = rule.subject(row);
		await deleteAndLog(rule.table, { tx, subject });
		return { subject, state: {}, undoable: true, rows };
	};
	const { referenced } = rule;
	return (id, options) => {
		const remove = () => runOperation({ ...recordDelete, apply }, { id }, options);
		return referenced ? refuseIfReferenced(remove, referenced()) : remove();
	};
}

/** A table whose records the tenant keeps in an order of its own, by `position`. */
type Ordered = SQLiteTable & TenantTable & { position: SQLiteColumn };

/**
 * The position after the last of the tenant's records of `table` (those in `scope`, e.g. a site's
 * locations), 0 for the first: where a new one goes.
 */
export async function nextPosition(runner: Runner, table: Ordered, scope?: SQL): Promise<number> {
	const [{ last }] = await runner
		.select({ last: sql<number | null>`max(${table.position})` })
		.from(table)
		.where(and(inTenant(table), scope));
	return last === null ? 0 : last + 1;
}

/** A record whose place `reorder()` changed: where it was (`from`) and is now (`to`), from 0. */
export interface Moved {
	id: number;
	from: number;
	to: number;
}

/**
 * Moves the tenant's record `id` of `table` one place `direction` among those in `scope` (e.g. a
 * unit's components), past its neighbour, in `tx`. They're numbered afresh from 0, so places that
 * were equal or had gaps between them are in order. Returns the records whose place changed (none
 * for the first one up or the last one down), for the caller to log.
 */
export async function reorder(
	tx: Transaction,
	table: Ordered,
	id: number,
	direction: MoveDirection,
	scope?: SQL,
): Promise<Moved[]> {
	const rows = await tx
		.select({ id: table.id, position: table.position })
		.from(table)
		.where(and(inTenant(table), scope))
		.orderBy(table.position, table.id);
	const order = moved(
		rows,
		rows.findIndex((row) => row.id === id),
		direction,
	);
	if (order.every((row, i) => row === rows[i])) return [];
	const changed = order
		.map((row, to) => ({ id: row.id as number, from: row.position as number, to }))
		.filter((row) => row.from !== row.to);
	for (const row of changed) {
		await tx.update(table).set({ position: row.to }).where(idInTenant(table, row.id));
	}
	return changed;
}

/**
 * The tenant's record of `table` (in `scope`, e.g. a site's locations; but `except`, the one being
 * renamed) named `name` in any case, if there is one. Compared with SQLite's `lower()`, as the
 * unique indexes compare them: it lowers ASCII letters only.
 */
export async function nameTaken<T extends SQLiteTable & TenantTable & { name: SQLiteColumn }>(
	runner: Runner,
	table: T,
	name: string,
	{ scope, except }: { scope?: SQL; except?: number } = {},
): Promise<T["$inferSelect"] | undefined> {
	const [taken] = await runner
		.select()
		.from(table as SQLiteTable)
		.where(
			and(
				inTenant(table),
				scope,
				eq(sql`lower(${table.name})`, sql`lower(${name})`),
				except === undefined ? undefined : ne(table.id, except),
			),
		);
	return taken as T["$inferSelect"] | undefined;
}
