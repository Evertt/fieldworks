import { and, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { currentDay } from "#lib/dates.ts";
import { visible } from "#lib/server/access/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { outdated, workReportRevision } from "#lib/server/activity/version.ts";
import {
	currentTenant,
	inTenant,
	noteOwner,
	engineerOrderNotFound,
	idInTenant,
	type OrderRef,
	orderNamed,
} from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { order, orderWork } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { type FieldAction, fieldActions, fieldRefusal } from "../lifecycle.ts";
import { engineerWorksOn } from "./crew.ts";
import { type SignedWork, transitionOrder } from "./lifecycle.ts";
import { checkPhotoReview } from "./photo-context.ts";
import { type SignedMail, signedMail } from "./signed-mail.ts";
import { hasTime } from "./time.ts";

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
		columns: {
			id: true,
			number: true,
			status: true,
			laborHours: true,
			customerId: true,
			scheduledFor: true,
			scheduledUntil: true,
		},
		where: and(orderNamed(ref), theirs),
	});
	if (!found) engineerOrderNotFound(ref);
	if (action && !fieldActions(found.status)[action]) throw new Refused(fieldRefusal(found.status));
	return found;
}

/** The order an engineer opened: its id, and the customer and engineer it was opened for. */
export interface OpenedVisit {
	id: number;
	customerId: number;
	owner: string;
}

/** The order under way as they opened it: refuses one that's now for another customer, or a page
 * that another engineer had open. */
async function openedVisit(runner: Runner, { id, customerId, owner }: OpenedVisit) {
	const job = await findEngineerOrder(runner, { id }, "work");
	if (job.customerId !== customerId || owner !== noteOwner())
		throw new Refused(m.common_save_changed());
	return job;
}

/** Checks that it's still as they opened it, and that they work on it today. */
export async function currentVisit(runner: Runner, visit: OpenedVisit) {
	const job = await openedVisit(runner, visit);
	if (!(await engineerWorksOn(job, currentDay(), runner))) engineerOrderNotFound({ id: visit.id });
}

/** Sets out for a scheduled job, or starts it. Answers its number. */
export const moveJob = async (id: number, verb: "depart" | "start") =>
	(await db.transaction((tx) => transitionOrder(tx, { verb, id }))).number;

/** Read inside the same transaction that checks the assignment and commits a save or signature. */
async function savedWork(tx: Transaction, orderId: number) {
	const [work] = await tx
		.select({ text: orderWork.text, revision: workReportRevision(orderWork.orderId) })
		.from(orderWork)
		.where(and(inTenant(orderWork), eq(orderWork.orderId, orderId)));
	return work ?? { text: "", revision: 0 };
}

/** A single report for this crew, even on a job of several days. */
export const writeWorkPerformed = (input: OpenedVisit & { revision: number; text: string }) =>
	db.transaction(async (tx) => {
		const job = await openedVisit(tx, input);
		const work = await savedWork(tx, job.id);
		if (work.text === input.text) return { number: job.number, revision: work.revision };
		if (work.revision !== input.revision)
			throw new Refused({ path: ["revision"], message: m.portal_report_conflict() });
		const values = { text: input.text };
		await tx
			.insert(orderWork)
			.values({
				organizationId: currentTenant().organizationId,
				orderId: job.id,
				...values,
			})
			.onConflictDoUpdate({
				target: orderWork.orderId,
				set: values,
				setWhere: inTenant(orderWork),
			});
		// Record the change without copying customer-facing prose into the activity log.
		await recordActivity(tx, {
			action: "work_reported",
			subject: orderSubject(job),
		});
		return { number: job.number, revision: (await savedWork(tx, job.id)).revision };
	});

/**
 * Completes a job under way with its sign-off, and mails the work order to whoever `mail` names, in
 * one transaction. Answers its number, and whether the mail went out to everyone (it does when there
 * was none to send).
 */
export async function completeJob(
	id: number,
	signoff: SignedWork,
	mail: Omit<SignedMail, "id">,
	reviewedWork?: number,
	reviewedPhotos?: string,
) {
	const { number, delivered } = await db.transaction(async (tx) => {
		// What was signed was for the customer the engineer saw.
		const { customerId } = await findEngineerOrder(tx, { id });
		if (mail.customerId !== undefined && mail.customerId !== customerId)
			throw outdated(m.common_save_changed());
		// Older apps have no report to review. Never let them sign one unseen.
		const work = await savedWork(tx, id);
		if (reviewedWork === undefined && work.text) throw new Refused(m.portal_report_update());
		if (reviewedWork !== undefined && reviewedWork !== work.revision)
			throw new Refused({ path: ["reviewedWork"], message: m.portal_report_review() });
		await checkPhotoReview(tx, id, reviewedPhotos);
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
