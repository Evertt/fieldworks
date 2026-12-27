/**
 * Changes to a single order that the order's own pages and the list's bulk actions share, so
 * changing, assigning or deleting many orders refuses what doing it to one refuses.
 */

import { orderSubject } from "#lib/activity/index.ts";
import { isAwaitingAcceptance, isEditableOrder } from "#lib/models.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { engineer, order } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { captureRows } from "#lib/server/undo/rows.ts";

import { acceptFirst, notEditable } from "../lifecycle.ts";
import { refuseApprovedChange } from "./approval.ts";
import { colleaguesOf } from "./colleagues.ts";
import { moveWindow } from "./creation.ts";
import { refusedWhole, saveOrderParts } from "./hooks.ts";

/**
 * Deletes one of the current tenant's orders in `tx`, after the modules have let go of it (e.g. what
 * it held goes back into stock), and logs it. Refuses an invoiced order and one that a module
 * refuses to let go of; a 404 if there's no such order. Answers its log subject and the rows that
 * went with it, as the modules left them, to put back (`orderDelete`, `./operations.ts`). Its
 * photos' files stay in the store until the daily sweep finds that nothing names them any more.
 */
export async function dropOrder(tx: Transaction, id: number) {
	const found = orNotFound(
		await tx.query.order.findFirst({
			columns: { id: true, number: true, status: true, engineerId: true },
			where: idInTenant(order, id),
		}),
		m.orders_not_found_plain(),
	);
	if (!isEditableOrder(found.status)) throw new Refused(notEditable(found.number, "deleted"));
	await refuseApprovedChange(tx, id);
	await saveOrderParts({ tx, order: found, kind: "delete" }).catch(refusedWhole);
	const colleagueIds = (await colleaguesOf([id], tx)).map((one) => one.id);
	const rows = await captureRows(tx, order, found.id);
	await tx.delete(order).where(idInTenant(order, found.id));
	const subject = orderSubject(found);
	await recordActivity(tx, {
		action: "deleted",
		subject,
		// The bell and live feeds need everyone losing access, also on an unassigned order.
		...(found.engineerId !== null || colleagueIds.length > 0
			? {
					before: { engineerId: found.engineerId, ...(colleagueIds.length && { colleagueIds }) },
					after: { engineerId: null, ...(colleagueIds.length && { colleagueIds: [] }) },
				}
			: {}),
	});
	return { subject, rows };
}

/**
 * Why an engineer can't be assigned the current tenant's orders, if they can't: they're another
 * tenant's (or don't exist), or inactive. Planning (`transitionOrder()`'s `plan`) and bulk assigning
 * share it.
 */
export async function assigneeProblem(
	engineerId: number,
	tx: Transaction | typeof db = db,
): Promise<string | undefined> {
	const assignee = await tx.query.engineer.findFirst({
		columns: { name: true, active: true },
		where: idInTenant(engineer, engineerId),
	});
	if (!assignee) return m.orders_unknown_engineer();
	if (!assignee.active) return m.orders_engineer_inactive({ name: assignee.name });
	return undefined;
}

/** Assigns one of the tenant's orders to an active engineer or nobody. Returns the order as it was. */
export async function assignOrder(tx: Transaction, id: number, engineerId: number | null) {
	const found = orNotFound(
		await tx.query.order.findFirst({
			where: idInTenant(order, id),
		}),
		m.orders_not_found_plain(),
	);
	if (!isEditableOrder(found.status)) throw new Refused(notEditable(found.number, "changed"));
	if (found.engineerId === engineerId) return;
	if (isAwaitingAcceptance(found.status)) throw new Refused(acceptFirst(found.number));
	if (engineerId !== null) {
		const problem = await assigneeProblem(engineerId, tx);
		if (problem) throw new Refused(problem);
	}
	await tx.update(order).set({ engineerId }).where(idInTenant(order, id));
	const subject = orderSubject({ id, number: found.number });
	await recordActivity(tx, { action: "updated", subject, before: found, after: { engineerId } });
	return found;
}

/** Apply an external requester's revisions before dispatch. Never change the assignment or status. */
export async function reviseRequest(
	tx: Transaction,
	id: number,
	revision: Partial<Pick<typeof order.$inferSelect, "description" | "priority" | "scheduledFor">>,
	note: string,
) {
	const found = orNotFound(
		await tx.query.order.findFirst({ where: idInTenant(order, id) }),
		m.orders_not_found_plain(),
	);
	if (
		!isAwaitingAcceptance(found.status) &&
		found.status !== "quote" &&
		found.status !== "scheduled"
	)
		throw new Refused(notEditable(found.number, "changed"));
	const values =
		revision.scheduledFor === undefined
			? revision
			: { ...revision, ...moveWindow(found, revision.scheduledFor) };
	const [updated] = await tx.update(order).set(values).where(idInTenant(order, id)).returning();
	await recordActivity(tx, {
		action: "updated",
		subject: orderSubject(found),
		before: found,
		after: values,
		note,
	});
	return updated;
}
