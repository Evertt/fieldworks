/**
 * Putting a deleted record back, or letting go of it for good, for as long as it's kept
 * (`KEPT_FOR`): what "Recently deleted" does. Unlike the user's Undo (`./undo.ts`), a restore doesn't
 * mind that modules were switched on or off, or that something was logged since: it's as close as
 * today allows. The first to put a record back uses its deletion up.
 */
import { and, eq, gt } from "drizzle-orm";

import { subjectNoun, subjectTypes } from "#lib/activity/index.ts";
import { modules } from "#lib/modules/manifests.ts";
import { visible } from "#lib/server/access/index.ts";
import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { activity, deletion, deletionRow } from "#lib/server/db/schema.ts";
import { vote } from "#lib/server/extensions.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { restoring } from "#lib/undo/extensions.ts";

import type { CapturedRow, Json, Operation, Restored } from "./operation.ts";
import { RestoreConflict } from "./rows.ts";

/** The ways back, by name: `operations()`, which the caller gives since they import this folder. */
export type Ways = readonly Pick<Operation, "name" | "undo">[];
/** `note`: why, for the log. */
interface Options {
	note?: string;
}

/**
 * Uses the deletion up and answers its rows; none if it's gone. Its rows and the steps that would
 * undo it go with it, so what's put back finds no kept copy of itself.
 */
export async function claimRows(tx: Transaction, id: number): Promise<CapturedRow[] | undefined> {
	const rows = await tx
		.select({
			table: deletionRow.tableName,
			cleared: deletionRow.cleared,
			values: deletionRow.values,
		})
		.from(deletionRow)
		.where(and(inTenant(deletionRow), eq(deletionRow.deletionId, id)))
		.orderBy(deletionRow.position);
	const [claimed] = await tx
		.delete(deletion)
		.where(idInTenant(deletion, id))
		.returning({ id: deletion.id });
	return claimed && rows;
}

/** Puts a deleted record back with `operation`, unless a module refuses it (`restoring`). */
export async function putBack(
	tx: Transaction,
	operation: Ways[number],
	step: { subject: Subject & { id: number }; state: Json; rows: CapturedRow[] },
): Promise<Restored | void> {
	const restored = await operation.undo(tx, step);
	const { type, id } = step.subject;
	const refusals = await vote(restoring, { tx, type, id });
	if (refusals.length) throw new Refused(...refusals);
	return restored;
}

/**
 * Marks the entry `entryId` as reversed and logs that, its changes the other way round, but those of
 * the fields that came back `emptied`.
 */
export async function logReversal(
	tx: Transaction,
	entryId: number,
	{
		emptied = [],
		...reversal
	}: {
		action: "undone" | "restored";
		subject: Subject;
		note?: string;
		emptied?: readonly string[];
	},
) {
	// Without an entry (it may be gone from the log before the deletion is) there's only the reversal.
	const [entry] = await tx
		.update(activity)
		.set({ undoneAt: Temporal.Now.instant() })
		.where(idInTenant(activity, entryId))
		.returning({ changes: activity.changes });
	const before: Record<string, unknown> = {},
		after: Record<string, unknown> = {};
	for (const [field, [was, now]] of Object.entries(entry?.changes ?? {})) {
		if (emptied.includes(field)) continue;
		before[field] = now;
		after[field] = was;
	}
	// Given no field at all, it would log nothing.
	const changed = Object.keys(after).length > 0;
	await recordActivity(tx, { ...reversal, ...(changed && { before, after }) });
}

/**
 * The tenant's deletion `id`; a 404 once it's used or too old, or where the viewer changes no record
 * of its type at all (a module that's off, a manager's setting). Not which of them they may change:
 * the row that would tell is gone, so the gates of who calls this decide who gets here.
 */
async function claim(tx: Transaction, id: number) {
	const [found] = await tx
		.select()
		.from(deletion)
		.where(and(idInTenant(deletion, id), gt(deletion.keptUntil, Temporal.Now.instant())));
	const theirs = found && (await visible(found.subjectType, "change"));
	const kept = orNotFound(theirs && found, m.common_error_not_found());
	const { subjectType: type, subjectId, subjectLabel: label, operation, entryId } = kept;
	return { subject: { type, id: subjectId, label }, operation, entryId };
}

/** Why the record known by `label` can't come back, as someone who restores it reads it. */
function restoreRefusal({ reason, first }: RestoreConflict, label: string) {
	if (!first) {
		const messages = {
			gone: m.common_restore_gone,
			in_use: m.common_restore_in_use,
			changed: m.common_restore_changed,
		};
		return new Refused(messages[reason]({ label }));
	}
	// Of all modules: one that's switched off now may have kept it.
	const known = subjectTypes(modules.map((module) => module.id))[first.type];
	const subject = `${subjectNoun(first.type, known)} ${first.label}`;
	return new Refused(m.common_restore_first({ subject, label }));
}

/**
 * Puts the record of the tenant's deletion `id` back and logs it (`restored`), with its deletion
 * marked as reversed. Refuses (`Refused`, with the reason) what can't come back as things are now,
 * and then changes nothing. `leftOut`: whether a part stayed behind, since what that belonged to is
 * gone for good. A 404 as `claim()`'s.
 */
export function restoreDeletion(
	id: number,
	operations: Ways,
	{ note }: Options = {},
): Promise<{ subject: Subject; leftOut: boolean }> {
	return db.transaction(async (tx) => {
		const { subject, operation: name, entryId } = await claim(tx, id);
		const rows = (await claimRows(tx, id))!;
		let restored: Restored | void;
		try {
			const operation = operations.find((each) => each.name === name);
			if (!operation) throw new RestoreConflict("changed", name);
			restored = await putBack(tx, operation, { subject, state: {}, rows });
		} catch (thrown) {
			throw thrown instanceof RestoreConflict ? restoreRefusal(thrown, subject.label) : thrown;
		}
		await logReversal(tx, entryId, {
			action: "restored",
			subject,
			note,
			emptied: restored?.emptied,
		});
		return { subject, leftOut: restored?.leftOut ?? false };
	});
}

/**
 * Deletes what was kept of the tenant's deletion `id` for good, and logs it (`erased`). Its files
 * go with the daily sweep. A 404 as `restoreDeletion()`'s.
 */
export function eraseDeletion(id: number, { note }: Options = {}): Promise<Subject> {
	return db.transaction(async (tx) => {
		const { subject } = await claim(tx, id);
		await tx.delete(deletion).where(idInTenant(deletion, id));
		await recordActivity(tx, { action: "erased", subject, note });
		return subject;
	});
}
