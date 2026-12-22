/**
 * Whether a record changed since: its version is its newest entry in the activity log. An edit form
 * keeps the version it was filled from and posts it, and its save refuses with `refuseIfChanged()`,
 * in its transaction, once there's a newer one.
 *
 * A query that fills a form finds the records' ids, reads their versions, and only then the records
 * by those ids: a change made meanwhile costs a refusal that wasn't needed at worst, where a version
 * newer than its data would overwrite the change silently.
 *
 * What counts is what the record's form saves. An order's form saves its modules' parts too, so the
 * entries of its parts (a line, a checklist) count, but its notes and photos, which no form shows,
 * don't. A customer, an engineer or a unit counts only the entries about itself.
 *
 * An undo asks the same (`newestEntry()`), but leaves out what was undone: once B's change on top of
 * A's is undone, A may undo theirs. For a form both count, since it may have been filled in between.
 */
import { and, desc, eq, gt, isNull, max, ne, or, type SQL, sql } from "drizzle-orm";

import { fieldLabel, subjectNoun, subjectTypes } from "#lib/activity/index.ts";
import { modules } from "#lib/modules/manifests.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { currentUser, idsInTenant, inTenant } from "#lib/server/auth/index.ts";
import type { Runner, Transaction } from "#lib/server/db/index.ts";
import { activity, customer, engineer, equipment, order } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

/** A record whose edit form checks its version, by its activity subject type. */
export type Versioned = "order" | "customer" | "engineer" | "equipment";

/** The records' tables, whose ids the log has as text. */
const tables = { order, customer, engineer, equipment };

/** The entries about a record of `type` itself that count, whichever record it is. */
const countsItself = (type: string) =>
	and(
		eq(activity.subjectType, type),
		type === "order" ? ne(activity.action, "note_added") : undefined,
	);

/** The entries about a part of a record of `type` that count: none unless its parts do. */
const countsAsPart = (type: string) =>
	type === "order"
		? and(eq(activity.parentType, type), ne(activity.subjectType, "order_photo"))
		: undefined;

/**
 * The entries that count for these records, of those the viewer may read (the access registry's
 * answer): the ones about themselves, and those about their parts, for a type whose parts count.
 */
async function counting(type: Versioned, ids: readonly number[]) {
	const table = tables[type];
	const theirs = sql`(select cast(${table.id} as text) from ${table} where ${and(
		idsInTenant(table, [...ids]),
		await visibleOrNone(type),
	)})`;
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
export async function versionsOf(
	runner: Runner,
	type: Versioned,
	ids: readonly number[],
): Promise<Map<number, number>> {
	const versions = new Map(ids.map((id) => [id, 0]));
	if (!ids.length) return versions;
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
			const id = Number(row.id);
			versions.set(id, Math.max(versions.get(id) ?? 0, row.version ?? 0));
		}
	};
	const { own, ofParts } = await counting(type, ids);
	await newest(activity.subjectId, own);
	if (ofParts) await newest(activity.parentId, ofParts);
	return versions;
}

/** A refusal that only loading the latest version gets past: the form shows it with a Reload. */
export const outdated = (message: string) => new Refused({ path: ["version"], message });

/** The most fields and parts a refusal names. */
const MAX_NAMED = 3;

/**
 * Refuses a form's save (`Refused`, on its `version`) unless `version` is the record's: the message
 * says who made the newest change and which fields, or parts of it, changed since.
 */
export async function refuseIfChanged(
	tx: Transaction,
	{ type, id }: { type: Versioned; id: number },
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
	// A version it never had.
	if (!since.length) throw outdated(m.common_save_changed());

	// Of all modules: one that's switched off now may have logged a part.
	const types = subjectTypes(modules.map((module) => module.id));
	const names = [
		...new Set(
			since.flatMap(({ subjectType, changes }) => {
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
	const [{ userId, userName }] = since;
	throw outdated(
		userId === currentUser().id
			? m.common_save_changed_by_you({ fields })
			: m.common_save_changed_by({ name: userName || m.activity_system_user(), fields }),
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
				isNull(activity.undoneAt),
				ne(activity.action, "undone"),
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
