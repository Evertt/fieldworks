import { isHttpError } from "@sveltejs/kit";
import { and, desc, eq } from "drizzle-orm";

import { UNDO_GRACE_SECONDS } from "#lib/activity/undo.ts";
import type { BulkResult } from "#lib/components/data-table/bulk-actions.ts";
import { visible } from "#lib/server/access/index.ts";
import type { Subject } from "#lib/server/activity/index.ts";
import { newestEntry } from "#lib/server/activity/version.ts";
import { currentTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { undoStep } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { claimRows, logReversal, putBack, type Ways } from "./restore.ts";
import { RestoreConflict } from "./rows.ts";
import { ownSteps } from "./run.ts";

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
	const [claimed] = await tx.delete(undoStep).where(where).returning({ id: undoStep.id });
	if (!claimed) throw unavailable();
	const rows = deletionId === null ? [] : await claimRows(tx, deletionId);
	if (!rows) throw unavailable();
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
	const back = { subject, state, rows };
	const restored = await (deletionId === null
		? operation.undo(tx, back)
		: putBack(tx, operation, back));
	// Undo promises it whole. A restore may leave a part out, and says so: the deletion stays for that.
	if (restored?.leftOut) throw new RestoreConflict("gone", type);
	await logReversal(tx, entryId, { action: "undone", subject, emptied: restored?.emptied });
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
