import { isHttpError } from "@sveltejs/kit";
import { and, desc, eq } from "drizzle-orm";

import { UNDO_GRACE_SECONDS } from "#lib/activity/undo.ts";
import type { BulkResult } from "#lib/components/data-table/bulk-actions.ts";
import { visible } from "#lib/server/access/index.ts";
import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { newestEntry } from "#lib/server/activity/version.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { activity, deletion, deletionRow, undoStep } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import type { Operation } from "./operation.ts";
import { RestoreConflict } from "./rows.ts";
import { ownSteps } from "./run.ts";

type Ways = readonly Pick<Operation, "name" | "undo">[];
/** `undone`: the records it put back, and whether that brought them back from being deleted. */
type UndoResult = BulkResult & { undone: (Subject & { restored: boolean })[] };

function unavailable() {
	return new Refused(m.common_undo_unavailable());
}

async function undoOne(tx: Transaction, token: string, id: number, operations: Ways) {
	const where = and(ownSteps(token), eq(undoStep.id, id));
	const [step] = await tx.select().from(undoStep).where(where);
	if (!step) throw unavailable();
	const { deletionId, entryId, subjectType: type, subjectId, subjectLabel: label, state } = step;
	// Deleting the snapshot cascades to its rows and steps. Read everything first.
	const rows =
		deletionId === null
			? []
			: await tx
					.select({
						table: deletionRow.tableName,
						cleared: deletionRow.cleared,
						values: deletionRow.values,
					})
					.from(deletionRow)
					.where(and(inTenant(deletionRow), eq(deletionRow.deletionId, deletionId)))
					.orderBy(deletionRow.position);
	const [claimed] = await tx.delete(undoStep).where(where).returning({ id: undoStep.id });
	if (!claimed) throw unavailable();
	if (deletionId !== null) {
		const [removed] = await tx
			.delete(deletion)
			.where(idInTenant(deletion, deletionId))
			.returning({ id: deletion.id });
		if (!removed) throw unavailable();
	}
	const subject = { type, id: subjectId, label };
	const { modules, user } = currentTenant();
	if (
		JSON.stringify(modules.toSorted()) !== JSON.stringify(step.modules) ||
		!(await visible(type, "change"))
	)
		throw unavailable();
	const latest = await newestEntry(tx, subject);
	if (latest?.id !== entryId) {
		throw new Refused(
			latest?.userId === user.id
				? m.common_undo_changed_by_you()
				: latest?.userName
					? m.common_undo_changed_by({ name: latest.userName })
					: m.common_undo_changed_since(),
		);
	}
	const operation = operations.find((o) => o.name === step.operation);
	if (!operation) throw unavailable();
	await operation.undo(tx, { subject, state, rows });
	const [entry] = await tx
		.update(activity)
		.set({ undoneAt: Temporal.Now.instant() })
		.where(idInTenant(activity, entryId))
		.returning({ changes: activity.changes });
	const before: Record<string, unknown> = {},
		after: Record<string, unknown> = {};
	for (const [field, [was, now]] of Object.entries(entry.changes ?? {})) {
		before[field] = now;
		after[field] = was;
	}
	await recordActivity(tx, {
		action: "undone",
		subject,
		...(entry.changes ? { before, after } : {}),
	});
	return { ...subject, restored: deletionId !== null };
}

export async function undoToken(token: string, operations: Ways): Promise<UndoResult> {
	const steps = await db
		.select({ id: undoStep.id, label: undoStep.subjectLabel, expiresAt: undoStep.expiresAt })
		.from(undoStep)
		.where(ownSteps(token))
		.orderBy(desc(undoStep.id));
	const cutoff = Temporal.Now.instant().subtract({ seconds: UNDO_GRACE_SECONDS });
	if (
		!steps.length ||
		steps.some((s) => !s.expiresAt || Temporal.Instant.compare(s.expiresAt, cutoff) <= 0)
	)
		throw unavailable();
	const result: UndoResult = { done: 0, skipped: [], missing: 0, undone: [] };
	let unexpected = false;
	for (const { id, label } of steps) {
		try {
			const restored = await db.transaction((tx) => undoOne(tx, token, id, operations));
			result.undone.push(restored);
			result.done++;
		} catch (error) {
			if (error instanceof RestoreConflict)
				result.skipped.push({ label, reason: m.common_undo_no_room({ label }) });
			else if (error instanceof Refused) result.skipped.push({ label, reason: error.message });
			else if (isHttpError(error, 404)) result.missing++;
			else {
				console.error(error);
				unexpected = true;
				result.skipped.push({ label, reason: m.common_error_generic() });
			}
		}
	}
	if (!result.done && !unexpected)
		throw new Refused(result.skipped[0]?.reason ?? m.common_undo_unavailable());
	return result;
}
