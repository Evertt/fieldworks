import { and } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { visible } from "#lib/server/access/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { outdated } from "#lib/server/activity/version.ts";
import {
	engineerOrderNotFound,
	idInTenant,
	type OrderRef,
	orderNamed,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { type FieldAction, fieldActions, fieldRefusal } from "../lifecycle.ts";
import { type SignedWork, transitionOrder } from "./lifecycle.ts";
import { type SignedMail, signedMail } from "./signed-mail.ts";
import { hasTime } from "./time.ts";
import { previewWorkOrder } from "./work-order.ts";
import { reviewOrder } from "./work-record.ts";

/**
 * One of the signed-in engineer's orders, by id or number, in a transaction or not: the access
 * registry says it's theirs to touch (`visible("order", "change")`), and with an `action`, only if
 * they may do it with the order in its current status (see `fieldActions`, which stays the
 * lifecycle's). Otherwise the scope's 404 (not theirs, or missing) or what's in the way. The
 * engineer portal and the modules that add to its order page share it.
 */
export async function findEngineerOrder(
	runner: Transaction | typeof db,
	ref: OrderRef,
	action?: FieldAction,
) {
	const theirs = await visible("order", "change");
	if (!theirs) engineerOrderNotFound(ref);
	const found = await runner.query.order.findFirst({
		columns: { id: true, number: true, status: true, laborHours: true, customerId: true },
		where: and(orderNamed(ref), theirs),
	});
	if (!found) engineerOrderNotFound(ref);
	if (action && !fieldActions(found.status)[action]) throw new Refused(fieldRefusal(found.status));
	return found;
}

/** The current engineer must still be able to work on this exact order. */
export function readVisitReview(number: string) {
	return db.transaction(async (tx) => {
		const { id } = await findEngineerOrder(tx, { number }, "work");
		const printed = await reviewOrder(id, tx);
		if (!printed) engineerOrderNotFound({ number });
		return previewWorkOrder(printed, tx);
	});
}

/** Sets out for a scheduled job, or starts it. Answers its number. */
export const moveJob = async (id: number, verb: "depart" | "start") =>
	(await db.transaction((tx) => transitionOrder(tx, { verb, id }))).number;

/**
 * Completes a job under way with its sign-off, and mails the work order to whoever `mail` names, in
 * one transaction. Answers its number, and whether the mail went out to everyone (it does when there
 * was none to send).
 */
export async function completeJob(id: number, signoff: SignedWork, mail: Omit<SignedMail, "id">) {
	const { number, delivered } = await db.transaction(async (tx) => {
		// What was signed was for the customer the engineer saw.
		const { customerId } = await findEngineerOrder(tx, { id });
		if (mail.customerId !== undefined && mail.customerId !== customerId)
			throw outdated(m.common_save_changed());
		const finished = await transitionOrder(tx, { verb: "complete", id, signoff });
		const mailing = mail.mailCustomer || mail.recipients.length > 0;
		return {
			number: finished.number,
			delivered: mailing
				? // An app from before the attachment said that a recipient needs access: they get the link.
					await signedMail(tx, { id, ...mail }, mail.customerId !== undefined)
				: undefined,
		};
	});
	return { number, delivered: delivered?.() ?? true };
}

/**
 * Sets the hours of labour on a job under way, unless time is registered on it per visit, which they
 * then follow: answers nothing in that case, else its number.
 */
export const setHours = (id: number, laborHours: number) =>
	db.transaction(async (tx) => {
		const found = await findEngineerOrder(tx, { id }, "work");
		if (await hasTime(tx, found.id)) return undefined;
		const after = { laborHours };
		await tx.update(order).set(after).where(idInTenant(order, found.id));
		await recordActivity(tx, {
			action: "updated",
			subject: orderSubject(found),
			before: found,
			after,
		});
		return found.number;
	});
