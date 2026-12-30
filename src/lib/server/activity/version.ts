/**
 * An edit form posts the version it was filled from (the newest activity entry).
 * In the save transaction, `refuseIfChanged()` refuses the save if a newer version exists.
 *
 * Read ids, then versions, then records. A concurrent change can cost a refusal, but a version
 * newer than the data could silently overwrite that change.
 *
 * What counts is what the record's form saves. An order's form saves its modules' parts too, so the
 * entries of its parts (a line, a checklist) count, but its notes don't, nor what no form of
 * the order saves (`besidesForm`: a photo, a loose part). A customer, an engineer or a unit counts only the entries about itself.
 *
 * An undo asks the same (`newestEntry()`), but leaves out what was undone: once B's change on top of
 * A's is undone, A may undo theirs. For a form both count, since it may have been filled in between.
 */
import { and, desc, eq, getTableName, gt, max, or, type SQL, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import {
	type LoggedType,
	actionsWithoutEdit,
	fieldLabel,
	subjectNoun,
	subjectTypes,
	typesBesidesForm,
} from "#lib/activity/index.ts";
import { brand } from "#lib/brand.ts";
import { readableTypes, rowOf, visibleOrNone } from "#lib/server/access/index.ts";
import { audienceOf } from "#lib/server/access/viewer.ts";
import { currentTenant, currentUser, inTenant } from "#lib/server/auth/index.ts";
import type { Runner, Transaction } from "#lib/server/db/index.ts";
import { inList, notInList } from "#lib/server/db/parameters.ts";
import { activity } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { stillStands } from "./standing.ts";

/**
 * A record whose edit form checks its version, by its activity subject type: core's or a module's,
 * kept in a table of its own (`rowOf()`).
 */
export type Versioned = LoggedType;

/**
 * The entries about a record of `type` itself that count, whichever record it is: those of an
 * action that edits it (`actionPolicy()`).
 */
const countsItself = (type: string) =>
	and(eq(activity.subjectType, type), notInList(activity.action, actionsWithoutEdit));

/** The entries about a part of a record of `type` that count: none unless its parts do. */
const countsAsPart = (type: string) =>
	type === "order"
		? and(eq(activity.parentType, type), notInList(activity.subjectType, typesBesidesForm()))
		: undefined;

/**
 * The entries that count for these records, of those the viewer may read (the access registry's
 * answer): the ones about themselves, and those about their parts, for a type whose parts count.
 */
async function counting(type: Versioned, ids: readonly (string | number)[]) {
	// An order type has a stable key even when its settings are back to defaults.
	if (type === "order_type")
		return {
			own: and(inTenant(activity), countsItself(type), inList(activity.subjectId, ids))!,
			ofParts: undefined,
		};
	const row = rowOf(type);
	// The log has their ids as text. None count of a module that was switched off meanwhile.
	const theirs =
		type === "company" && ids.includes(currentTenant().organizationId)
			? sql`(select ${currentTenant().organizationId})`
			: row
				? sql`(select cast(${row.idColumn} as text) from ${row.table} where ${and(
						inTenant(row.table),
						inList(row.idColumn, [...ids]),
						await visibleOrNone(type),
					)})`
				: sql`(select null where 0)`;
	const parts = countsAsPart(type);
	return {
		own: and(inTenant(activity), countsItself(type), sql`${activity.subjectId} in ${theirs}`)!,
		ofParts: parts && and(inTenant(activity), parts, sql`${activity.parentId} in ${theirs}`)!,
	};
}

/**
 * The version of each of the tenant's records `ids`: the id of its newest entry that counts, 0
 * without one. Read it before the records (see above).
 */
export async function versionsOf<Id extends number | string>(
	runner: Runner,
	type: Versioned,
	ids: readonly Id[],
): Promise<Map<Id, number>> {
	const versions = new Map(ids.map((id) => [id, 0]));
	if (!ids.length) return versions;
	const keys = new Map(ids.map((id) => [String(id), id]));
	const newest = async (
		record: typeof activity.subjectId | typeof activity.parentId,
		where: SQL,
	) => {
		const rows = await runner
			.select({ id: record, version: max(activity.id) })
			.from(activity)
			.where(where)
			.groupBy(record);
		for (const row of rows) {
			const id = keys.get(String(row.id));
			if (id === undefined) continue;
			versions.set(id, Math.max(versions.get(id) ?? 0, row.version ?? 0));
		}
	};
	const { own, ofParts } = await counting(type, ids);
	await newest(activity.subjectId, own);
	if (ofParts) await newest(activity.parentId, ofParts);
	return versions;
}

/** Qualify the outer column even when Drizzle simplifies a single-table selection. */
function newestFor(column: SQLiteColumn, scope: SQL | undefined, id: SQLiteColumn) {
	const key = sql`${sql.identifier(getTableName(column.table))}.${sql.identifier(column.name)}`;
	return sql<number>`coalesce((select max(${activity.id}) from ${activity} where ${and(inTenant(activity), scope, sql`${id} = cast(${key} as text)`)}), 0)`;
}

/** On an access-scoped order, just the crew’s report. A note or another job change never advances it. */
export const workReportRevision = (column: SQLiteColumn) =>
	newestFor(
		column,
		and(eq(activity.subjectType, "order"), eq(activity.action, "work_reported")),
		activity.subjectId,
	);

/** The single-statement form of versionsOf for an already access-scoped select. */
export function editVersion(
	type: Exclude<Versioned, "order_type" | "company">,
	column: SQLiteColumn,
) {
	const own = newestFor(column, countsItself(type), activity.subjectId);
	const parts = countsAsPart(type);
	return parts
		? sql<number>`max(${own},${newestFor(column, parts, activity.parentId)})`
		: sql<number>`${own}`;
}

/** A refusal that only loading the latest version gets past: the form shows it with a Reload. */
export const outdated = (message: string) => new Refused({ path: ["version"], message });

/** The most fields and parts a refusal names. */
const MAX_NAMED = 3;

/**
 * Refuses a form's save (`Refused`, on its `version`) unless `version` is the record's: the message
 * says who made the newest change and which fields, or parts of it, changed since. Every change that
 * counts refuses it, but the message names only what the viewer may see elsewhere: no part of a type
 * they don't read (of a module that's off), and, as in the feeds, a person only to the office.
 */
export async function refuseIfChanged(
	tx: Transaction,
	{ type, id }: { type: Versioned; id: number | string },
	version: number,
): Promise<void> {
	if ((await versionsOf(tx, type, [id])).get(id) === version) return;
	const { own, ofParts } = await counting(type, [id]);
	const since = await tx
		.select({
			subjectType: activity.subjectType,
			userId: activity.userId,
			userName: activity.userName,
			changes: activity.changes,
		})
		.from(activity)
		.where(and(gt(activity.id, version), or(own, ofParts)))
		.orderBy(desc(activity.id));
	const readable = new Set(await readableTypes());
	const [newest] = since;
	const byYou = newest?.userId === currentUser().id;
	// A version it never had, or a newest change they may not hear of.
	if (!newest || !readable.has(newest.subjectType) || !(byYou || audienceOf() === "office"))
		throw outdated(m.common_save_changed());

	const types = subjectTypes(currentTenant().modules);
	const names = [
		...new Set(
			since.flatMap(({ subjectType, changes }) => {
				if (!readable.has(subjectType)) return [];
				const known = types[subjectType];
				const fields = subjectType === type ? Object.keys(changes ?? {}) : [];
				return fields.length
					? fields.map((field) => fieldLabel(field, known?.fields?.[field]))
					: [subjectNoun(subjectType, known)];
			}),
		),
	];
	const named = names.slice(0, MAX_NAMED).join(", ");
	const more = names.length - MAX_NAMED;
	const fields = more > 0 ? m.common_save_changed_more({ fields: named, count: more }) : named;
	throw outdated(
		byYou
			? m.common_save_changed_by_you({ fields })
			: m.common_save_changed_by({
					name: newest.userName || m.activity_system_user({ app: brand.name }),
					fields,
				}),
	);
}

/**
 * The newest entry that counts for an undo of a change to this record, also when it was deleted:
 * leaves out what was undone, and the undos.
 */
export async function newestEntry(
	tx: Transaction,
	{ type, id }: { type: string; id: number },
): Promise<{ id: number; userName: string; userId: string | null } | undefined> {
	const parts = countsAsPart(type);
	const [entry] = await tx
		.select({ id: activity.id, userName: activity.userName, userId: activity.userId })
		.from(activity)
		.where(
			and(
				inTenant(activity),
				or(
					and(countsItself(type), eq(activity.subjectId, String(id))),
					parts && and(parts, eq(activity.parentId, String(id))),
				),
				stillStands(activity),
			),
		)
		.orderBy(desc(activity.id))
		.limit(1);
	return entry;
}

/** Whether `entryId` is the record's newest entry for an undo (`newestEntry()`). */
export const isNewest = async (
	tx: Transaction,
	record: { type: string; id: number },
	entryId: number,
): Promise<boolean> => (await newestEntry(tx, record))?.id === entryId;
