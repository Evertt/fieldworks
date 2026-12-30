/**
 * The engineer portal's data: only the signed-in engineer's own orders. Every function is gated by
 * `forEngineers`, and every order lookup is scoped to the tenant and to their engineer id, so
 * another engineer's order (or another tenant's) is a 404, also by a tampered id.
 */
import { invalid } from "@sveltejs/kit";
import { and, asc, desc, eq, gte, isNotNull, lt, ne } from "drizzle-orm";
import * as v from "valibot";

import { everyLoggedType } from "#lib/activity/index.ts";
import { getCurrentUser } from "#lib/auth/session.remote.ts";
import { directionsTo } from "#lib/customers/index.ts";
import { currentDay, dayOf, startOfDay } from "#lib/dates.ts";
import { formatNumber } from "#lib/i18n/index.ts";
import { doneOrderStatuses, engineerWorkStatuses } from "#lib/models.ts";
import {
	assistedTimeSchema,
	meetingSite,
	timeSubmission,
	type TravelDay,
} from "#lib/orders/index.ts";
import {
	estimatesEnabled,
	completeJob,
	findEngineerOrder,
	moveJob,
	setHours,
	type SignedWork,
	signedMailFields,
	alongside,
	engineerWork,
	writeFieldNote,
	writeWorkPerformed,
	myDaysOn,
	orderCommitted,
	photosOf,
	pointsForPhotos,
	plannedIn,
	readWorkRecord,
	visitOf,
	reviewTime,
	registerAssistedTime,
	findTimeReceipt,
	reportToolsFor,
	sharedReportSite,
} from "#lib/orders/server/index.ts";
import { hiddenInt, id, laborHours, omittableText, recordId, text, textMax } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import {
	currentEngineer,
	engineersOwn,
	noteOwner,
	engineerOrderNotFound,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, order, orderTime } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { feedFor, liveFeed } from "#lib/server/live.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";
import { visitSequence } from "#lib/shells/engineer/extensions.ts";

import { arrivalBriefing, shortlistFindings } from "./arrival.server.ts";
import { groupByDay, optionalSignature, signature } from "./work.ts";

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

/** Share My work's assignment days and dispatcher's stop ordering. */
async function withVisitDays<T extends { id: number; scheduledFor: Temporal.Instant | null }>(
	open: T[],
) {
	const ids = open.map((job) => job.id);
	const [stops, ownDays] = await Promise.all([collect(visitSequence, ids), myDaysOn(ids)]);
	const placesOf = Map.groupBy(stops.flat(), (stop) => stop.orderId);
	return open.map((job) => {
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
}

/** An assigned stop is evidence against an automatic return, never proof of a journey. */
async function travelToday(id: number): Promise<TravelDay | null> {
	const day = currentDay();
	const mine = await visibleOrNone("order");
	const [open, completed, timed] = await Promise.all([
		db
			.select({
				id: order.id,
				scheduledFor: order.scheduledFor,
				scheduledUntil: order.scheduledUntil,
				name: customer.name,
			})
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(
				and(
					mine,
					inList(order.status, engineerWorkStatuses),
					plannedIn([null, { from: null, to: day.toString() }]),
				),
			)
			.orderBy(asc(order.scheduledFor), asc(order.id)),
		db
			.select({ id: order.id })
			.from(order)
			.where(
				and(
					mine,
					ne(order.id, id),
					inList(order.status, doneOrderStatuses),
					gte(order.completedAt, startOfDay(day)),
					lt(order.completedAt, startOfDay(day.add({ days: 1 }))),
				),
			)
			.limit(1),
		db
			.select({ id: orderTime.id })
			.from(orderTime)
			.where(
				and(
					await visibleOrNone("order_time"),
					await engineersOwn(orderTime.engineerId),
					ne(orderTime.orderId, id),
					eq(orderTime.day, day),
				),
			)
			.limit(1),
	]);
	const groups = groupByDay(await withVisitDays(open), day);
	const stops = groups.find((group) => group.day?.equals(day))?.orders ?? [];
	// Unfinished, undated or recently closed work makes the day ambiguous.
	// An office or crew completion alone doesn't prove this engineer was there.
	const uncertain = groups.some((group) => group.day === null) || completed.length > 0;
	const index = stops.findIndex((stop) => stop.id === id);
	if (index < 0) return null;
	const previousVisit = timed.length > 0;
	return {
		day,
		previousVisit,
		nextCustomer: stops[index + 1]?.name ?? null,
		firstVisit: index === 0 && !previousVisit && !uncertain,
		onlyVisit: stops.length === 1 && !previousVisit && !uncertain,
	};
}

/** The engineer's open work (scheduled or under way), and what they completed recently. */
export const getMyWork = forEngineers.query(async () => {
	const mine = await visibleOrNone("order");
	const [open, recent] = await Promise.all([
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
	]);
	const visits = await withVisitDays(open);
	const today = currentDay();
	// Where they're at work already, they needn't be shown the way to.
	const next = groupByDay(visits, today)
		.find((group) => group.day?.equals(today))
		?.orders.find((job) => job.status !== "in_progress");
	const record = next ? await readWorkRecord(await engineerWork({ id: next.id })) : null;
	const site = record && meetingSite(record.sites, record.siteId);
	return {
		open: visits,
		recent,
		next: next && site ? { id: next.id, url: directionsTo(site) } : null,
	};
});

async function assignedVisit(number: string) {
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
	return { found, record };
}

/** Optional uncached POST. The job always opens with its ordinary briefing. */
export const prioritizeFindings = forEngineers.command(v.string(), async (number) => {
	const result = await shortlistFindings(async () => {
		const { found, record } = await assignedVisit(number);
		return arrivalBriefing(found, record);
	});
	if (result !== "changed") return result;
	await getMyOrder(number).refresh();
	return null;
});

/**
 * One of the engineer's orders, with what they need on site: its work record (its units in the
 * order they're worked on, the sites they're at, the notes and the sign-off, see
 * `readWorkRecord()`), its photos, and whom to ask at the customer. A 404 for anyone else's.
 */
export const getMyOrder = forEngineers.query(v.string(), async (number) => {
	const { found, record } = await assignedVisit(number);
	const { units, sites, notes, time, signoff, unsigned } = record;
	const [photos, visit, colleagues, ownDays, travelDay, arrival, photoPoints] = await Promise.all([
		photosOf([found.id], { gallery: true }),
		visitOf(found),
		alongside(found.id),
		myDaysOn([found.id]),
		found.status === "in_progress" ? travelToday(found.id) : null,
		arrivalBriefing(found, record),
		pointsForPhotos(found.id),
	]);
	return {
		noteOwner: noteOwner(),
		arrival: arrival?.briefing ?? null,
		travelAssistance: estimatesEnabled(),
		workPerformed: record.workPerformed,
		workRevision: record.workRevision,
		reportTools: (sites.length ? sites.length === 1 : await sharedReportSite(found.id))
			? await reportToolsFor(found, ownDays.get(found.id))
			: undefined,
		order: { ...found, units },
		/** The days of a job of several that are theirs, if not all. */
		workerDays: ownDays.get(found.id) ?? null,
		sites,
		notes,
		time,
		/** Who else works on it. */
		colleagues,
		/** When they set out and started, to suggest the time of a new entry. */
		visit: { ...visit, timeReview: await reviewTime(found, visit, time, ownDays.get(found.id)) },
		travelDay,
		signoff,
		unsigned,
		photos: (photos.get(found.id) ?? []).filter((p) => !p.internal),
		internalPhotos: (photos.get(found.id) ?? []).filter((p) => p.internal),
		photoPoints,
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

export const saveAssistedTime = forEngineers.form(
	assistedTimeSchema,
	async ({ clientKey, timeReview, ...input }) => {
		refreshMyOrder(await registerAssistedTime(input, { clientKey, timeReview }));
	},
);

/** A POST bypasses cached reads. Never replay a mutation to find out if it arrived. */
export const checkAssistedTime = forEngineers.command(
	v.object({ orderId: recordId(), ...timeSubmission }),
	async (intent) => {
		const { number, saved } = await findTimeReceipt(intent);
		await getMyOrder(number).refresh();
		return saved;
	},
);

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

export const saveWorkPerformed = forEngineers.form(
	v.object({
		id: id(),
		customerId: id(),
		owner: v.string(),
		revision: hiddenInt({ min: 0 }),
		text: v.pipe(
			v.string(),
			v.transform((text) => text.replaceAll("\r\n", "\n").trim()),
			textMax(1000),
		),
	}),
	async (input) => {
		const { number, revision } = await writeWorkPerformed(input);
		await getMyOrder(number).refresh();
		return revision;
	},
);

const completeFields = v.object({
	reviewedPhotos: v.optional(v.string()),
	reviewedWork: v.optional(hiddenInt({ min: 0 })),
	...signedMailFields,
	signerName: omittableText(200),
	signature: optionalSignature(),
	/** The customer couldn't sign, for `unsignedReason`. */
	unsigned: v.optional(v.boolean(), false),
	unsignedReason: omittableText(300),
	/** Older installed apps don't send the name shown above the pad. */
	seenEngineer: v.optional(v.string()),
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
	async ({ id, signoff, seenEngineer, reviewedWork, reviewedPhotos, ...mail }, issue) => {
		// A rename can reach the server before the live update reaches the phone.
		if (seenEngineer !== undefined && seenEngineer !== (await currentEngineer()).name.trim()) {
			await getCurrentUser().refresh();
			invalid(issue.engineerSignature(m.portal_engineer_name_changed()));
		}
		const { number, delivered } = await completeJob(
			id,
			signoff,
			mail,
			reviewedWork,
			reviewedPhotos,
		);
		refreshMyOrder(number);
		return delivered;
	},
);
