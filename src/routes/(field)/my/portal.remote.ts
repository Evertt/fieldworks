/**
 * The engineer portal's data: only the signed-in engineer's own orders. Every function is gated by
 * `forEngineers`, and every order lookup is scoped to the tenant and to their engineer id, so
 * another engineer's order (or another tenant's) is a 404, also by a tampered id.
 */
import { invalid } from "@sveltejs/kit";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import * as v from "valibot";

import { everyLoggedType } from "#lib/activity/index.ts";
import { directionsTo } from "#lib/customers/index.ts";
import { currentDay, dayOf } from "#lib/dates.ts";
import { formatNumber } from "#lib/i18n/index.ts";
import { doneOrderStatuses, engineerWorkStatuses } from "#lib/models.ts";
import {
	approveWork,
	reviewedSigning,
	approvedCopy,
	prepareApproval,
	completeJob,
	findEngineerOrder,
	moveJob,
	setHours,
	type SignedWork,
	signedMailFields,
	alongside,
	engineerWork,
	writeFieldNote,
	myDaysOn,
	orderCommitted,
	photosOf,
	readVisitReview,
	readWorkRecord,
	visitOf,
} from "#lib/orders/server/index.ts";
import { visitSequence } from "#lib/portal/extensions.ts";
import { id, laborHours, omittableText, text, textMax, email, recordId } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { noteOwner, engineerOrderNotFound, tenantJoin, inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, order, orderCorrection } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { feedFor, liveFeed } from "#lib/server/live.ts";
import { Refused } from "#lib/server/refused.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";

import { groupByDay, optionalSignature, signature } from "./work.ts";

/** A read only. The engineer may preview their work while the PDF remains unavailable. */
export const getVisitReview = forEngineers.query(v.string(), readVisitReview);

const reviewFields = {
	id: recordId(),
	customerId: recordId(),
	result: v.pipe(v.string(), v.trim(), textMax(1000)),
	address: v.optional(email()),
	recipients: v.pipe(v.array(email()), v.maxLength(10)),
};

/** Recheck the session on the network before removing the handover screen. */
export const resumeFieldWork = forEngineers.command(v.string(), (owner) => {
	if (!owner || owner !== noteOwner()) throw new Refused(m.portal_visit_scope_denied());
	return true;
});

/** Commands avoid cached answers and keep the result and recipients out of URLs. */
export const prepareVisit = forEngineers.command(v.object(reviewFields), async (input) => {
	if (!reviewedSigning()) throw new Refused(m.portal_visit_disabled());
	return prepareApproval(input);
});

export const completeVisit = forEngineers.command(
	v.object({
		...reviewFields,
		revision: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
		operation: v.pipe(v.string(), v.uuid()),
		signoff: v.union([
			v.strictObject({
				engineerSignature: signature(m.portal_engineer_signature_required),
				signerName: v.pipe(text(m.portal_signer_required), textMax(200)),
				signature: signature(),
			}),
			v.strictObject({
				engineerSignature: signature(m.portal_engineer_signature_required),
				signerName: v.null(),
				signature: v.null(),
				unsignedReason: v.pipe(text(m.portal_unsigned_reason_required), textMax(300)),
			}),
		]),
	}),
	async (input) => {
		if (!reviewedSigning()) throw new Refused(m.portal_visit_disabled());
		const receipt = await approveWork(input);
		refreshMyOrder(receipt.number);
		return receipt;
	},
);

/** The columns of an order in the lists. */
const listColumns = {
	id: order.id,
	number: order.number,
	type: order.type,
	status: order.status,
	priority: order.priority,
	description: order.description,
	scheduledFor: order.scheduledFor,
	scheduledUntil: order.scheduledUntil,
	completedAt: order.completedAt,
	customer: { name: customer.name, city: customer.city },
};

/** The engineer's open work (scheduled or under way), and what they completed recently. */
export const getMyWork = forEngineers.query(async () => {
	const mine = await visibleOrNone("order");
	const [open, recent, corrections] = await Promise.all([
		db
			.select(listColumns)
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(and(mine, inList(order.status, engineerWorkStatuses)))
			.orderBy(asc(order.scheduledFor), asc(order.id)),
		db
			.select(listColumns)
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(and(mine, inList(order.status, doneOrderStatuses), isNotNull(order.completedAt)))
			.orderBy(desc(order.completedAt))
			.limit(10),
		reviewedSigning()
			? db
					.select({ id: order.id, number: order.number, customer: customer.name })
					.from(order)
					.innerJoin(...tenantJoin(customer, order.customerId))
					.innerJoin(
						orderCorrection,
						and(inTenant(orderCorrection), eq(orderCorrection.orderId, order.id)),
					)
					.where(and(mine, eq(order.status, "completed")))
					.orderBy(desc(orderCorrection.requestedAt), desc(order.id))
			: [],
	]);
	const ids = open.map((job) => job.id);
	const [stops, ownDays] = await Promise.all([collect(visitSequence, ids), myDaysOn(ids)]);
	const placesOf = Map.groupBy(stops.flat(), (stop) => stop.orderId);
	const visits = open.map((job) => {
		const places = (placesOf.get(job.id) ?? []).map(({ day, position }) => ({ day, position }));
		const first = job.scheduledFor && dayOf(job.scheduledFor);
		return {
			...job,
			/** The days of it that are theirs, if not all. */
			workerDays: ownDays.get(job.id) ?? null,
			places,
			/** Its place on its first day: what an installed app from before `places` reads. */
			position: places.find(({ day }) => first?.equals(day))?.position ?? null,
		};
	});
	const today = currentDay();
	// Where they're at work already, they needn't be shown the way to.
	const next = groupByDay(visits, today)
		.find((group) => group.day?.equals(today))
		?.orders.find((job) => job.status !== "in_progress");
	const record = next ? await readWorkRecord(await engineerWork({ id: next.id })) : null;
	const site = record?.sites[0];
	return {
		open: visits,
		corrections,
		recent,
		next: next && site ? { id: next.id, url: directionsTo(site) } : null,
	};
});

/**
 * One of the engineer's orders, with what they need on site: its work record (its units in the
 * order they're worked on, the sites they're at, the notes and the sign-off, see
 * `readWorkRecord()`), its photos, and whom to ask at the customer. A 404 for anyone else's.
 */
export const getMyOrder = forEngineers.query(v.string(), async (number) => {
	const scope = await engineerWork({ number });
	const [found, record] = await Promise.all([
		db.query.order.findFirst({
			columns: { externalId: false },
			where: scope.where,
			with: {
				customer: {
					columns: { name: true, contactName: true, phone: true, email: true, city: true },
				},
			},
		}),
		readWorkRecord(scope),
	]);
	if (!found || !record) engineerOrderNotFound({ number });
	const { units, sites, notes, time, signoff, unsigned } = record;
	const [photos, visit, colleagues, ownDays, awaitingSignature] = await Promise.all([
		photosOf([found.id]),
		visitOf(found),
		alongside(found.id),
		myDaysOn([found.id]),
		signoff
			? db.query.orderCorrection.findFirst({
					columns: { orderId: true },
					where: and(inTenant(orderCorrection), eq(orderCorrection.orderId, found.id)),
				})
			: undefined,
	]);
	return {
		noteOwner: noteOwner(),
		reviewedSigning: reviewedSigning(),
		copy: signoff || unsigned ? await approvedCopy(db, found, { audience: "engineer" }) : null,
		order: { ...found, units, awaitingSignature: !!awaitingSignature },
		/** The days of a job of several that are theirs, if not all. */
		workerDays: ownDays.get(found.id) ?? null,
		sites,
		notes,
		time,
		/** Who else works on it. */
		colleagues,
		/** When they set out and started, to suggest the time of a new entry. */
		visit,
		signoff,
		unsigned,
		photos: photos.get(found.id) ?? [],
	};
});

/**
 * The changes to what the portal shows, for the one live query a portal tab shares
 * (`provideChangeFeed()` in its layout), which tells the pages and cards that follow a record
 * (`refreshOnRecordChange()`, the list `refreshOnActivity()`): the engineer's own orders (also
 * one taken off them, once: `ACCESS_REVOKED`), the tenant's customers and units, and the sites of
 * their orders. What it tells is what the engineer may read (`feedFor()`), without who made it; see
 * `liveFeed()` for its answers.
 */
export const watchFieldChanges = forEngineers.query.live(() =>
	liveFeed(everyLoggedType(), feedFor()),
);

/**
 * Refreshes what the portal shows of an order after a change, the modules' cards on it too (they
 * refresh their own queries on `orders.committed`).
 */
function refreshMyOrder(number: string) {
	void getMyOrder(number).refresh();
	void getMyWork().refresh();
	orderCommitted({ number });
}

/**
 * Sets out for a scheduled job: it's then on the way, which the customer reads in their portal
 * (and is told of, see `tellReporter()`).
 */
export const setOut = forEngineers.form(v.object({ id: id() }), async (input) => {
	refreshMyOrder(await moveJob(input.id, "depart"));
});

/** A server round trip after a lost completion response. A cached page would be
 * inconclusive. This command only updates the client's views, never the job or its mail. */
export const checkCompletion = forEngineers.command(id(), async (orderId) => {
	const found = await findEngineerOrder(db, { id: orderId });
	await Promise.all([getMyOrder(found.number).refresh(), getMyWork().refresh()]);
	return found.status;
});

/** Starts a scheduled job (on the way to it or not): it's then in progress. */
export const startWork = forEngineers.form(v.object({ id: id() }), async (input) => {
	refreshMyOrder(await moveJob(input.id, "start"));
});

/**
 * Sets the hours of labour on a job under way, for installed apps from before time was registered
 * per visit; refused once there is such time, which the hours then follow.
 */
export const logHours = forEngineers.form(
	v.object({ id: id(), laborHours: laborHours() }),
	async (input, issue) => {
		if (input.laborHours > 24 * 14) invalid(issue.laborHours(m.portal_hours_too_many()));
		const number = await setHours(input.id, input.laborHours);
		if (!number) invalid(issue.laborHours(m.portal_hours_from_time()));
		refreshMyOrder(number);
	},
);

/** The longest note an engineer can write. */
const MAX_NOTE_LENGTH = 2000;

/** Adds a note to a job. */
export const addNote = forEngineers.form(
	v.object({ id: id(), text: text(m.portal_note_required) }),
	async (input, issue) => {
		if (input.text.length > MAX_NOTE_LENGTH) {
			invalid(issue.text(m.portal_note_too_long({ max: formatNumber(MAX_NOTE_LENGTH) })));
		}
		refreshMyOrder(await writeFieldNote(input));
	},
);

/** A dedicated acknowledgement, never a cached query or a retry of the online form. */
export const sendQueuedNote = forEngineers.command(
	v.object({
		id: id(),
		number: v.string(),
		owner: v.string(),
		key: v.pipe(v.string(), v.uuid()),
		text: v.pipe(text(m.portal_note_required), v.maxLength(MAX_NOTE_LENGTH)),
	}),
	async (input) => {
		refreshMyOrder(await writeFieldNote(input, input));
		return input.key;
	},
);

const completeFields = v.object({
	...signedMailFields,
	signerName: omittableText(200),
	signature: optionalSignature(),
	/** The customer couldn't sign, for `unsignedReason`. */
	unsigned: v.optional(v.boolean(), false),
	unsignedReason: omittableText(300),
	engineerSignature: signature(m.portal_engineer_signature_required),
});

/**
 * Completes a job under way with the work order's sign-off: the customer's name and signature, or
 * why they couldn't sign, and the engineer's own signature, in their name as the tenant knows them
 * (not one the form could send). A module may refuse it, e.g. while a checklist isn't completed.
 * Logged with who signed for the customer (or why nobody did), once the sign-off is in
 * (`transitionOrder()`'s `complete`). Answers whether the work order went out to everyone it was to
 * be mailed to.
 */
export const completeWork = forEngineers.form(
	v.pipe(
		completeFields,
		// Who signs and their signature are both there, unless the customer couldn't sign.
		v.forward(
			v.partialCheck(
				[["unsigned"], ["signerName"]],
				(input) => input.unsigned || !!input.signerName,
				m.portal_signer_required,
			),
			["signerName"],
		),
		v.forward(
			v.partialCheck(
				[["unsigned"], ["signature"]],
				(input) => input.unsigned || !!input.signature,
				m.portal_signature_required,
			),
			["signature"],
		),
		v.forward(
			v.partialCheck(
				[["unsigned"], ["unsignedReason"]],
				(input) => !input.unsigned || !!input.unsignedReason,
				m.portal_unsigned_reason_required,
			),
			["unsignedReason"],
		),
		v.transform(
			({ signerName, signature, unsigned, unsignedReason, engineerSignature, ...mail }) => ({
				...mail,
				signoff: (unsigned
					? { engineerSignature, signerName: null, signature: null, unsignedReason }
					: { engineerSignature, signerName, signature }) as SignedWork,
			}),
		),
	),
	async ({ id, signoff, ...mail }) => {
		if (reviewedSigning()) throw new Refused(m.portal_visit_disabled());
		const { number, delivered } = await completeJob(id, signoff, mail);
		refreshMyOrder(number);
		return delivered;
	},
);
