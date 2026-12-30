import { and, eq, isNull } from "drizzle-orm";
import * as v from "valibot";

import { getTimeZone } from "#lib/dates.ts";
import { formatDate } from "#lib/i18n/index.ts";
import type { CompanyTravelDestination, RecordCompanyLeg } from "#lib/orders/extensions.ts";
import {
	date,
	hiddenInt,
	id,
	optionalId,
	optionalNumber,
	optionalTime,
	wholeIn,
} from "#lib/schema.ts";
import { editVersion, outdated, refuseIfChanged } from "#lib/server/activity/version.ts";
import {
	asWorker,
	currentTenant,
	idInTenant,
	inTenant,
	sameTenant,
} from "#lib/server/auth/index.ts";
import { withTenantRefs } from "#lib/server/db/columns.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { orderTime, orderTimeReturn } from "#lib/server/db/schema.ts";
import { deleteAndLog, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { saveAndLog } from "#lib/server/save.ts";

import { workforceJourney as journey } from "./schema.ts";

/** An engineer has one company leg per order, day and previous stop. */
const companyLeg = (
	engineerId: number,
	day: Temporal.PlainDate,
	{ orderId, siteId }: { orderId: number; siteId: number },
) =>
	and(
		inTenant(journey),
		eq(journey.engineerId, engineerId),
		eq(journey.day, day),
		eq(journey.companyOrderId, orderId),
		eq(journey.companySiteId, siteId),
	);

/** A former company drive must not count twice if the policy or submitting client changed. */
export async function checkUnlinked(
	tx: Transaction,
	orderId: number,
	engineerId: number,
	day: Temporal.PlainDate,
) {
	const [existing] = await tx
		.select({ id: journey.id })
		.from(journey)
		.where(
			and(
				inTenant(journey),
				eq(journey.engineerId, engineerId),
				isNull(journey.entryId),
				eq(journey.companyOrderId, orderId),
				eq(journey.day, day),
			),
		)
		.limit(1);
	if (existing) throw new Refused(m.workforce_company_duplicate());
}

/** Keep the stored day and duplicate check correct even after the edited visit is deleted.
 * A new worker never inherits the original driver's pay or assignment. */
export const moveCompanyLeg: CompanyTravelDestination["move"] = async (
	tx,
	{ entryId, engineerId, workerName, day },
) => {
	const [existing] = await tx
		.select({ row: journey, stamp: editVersion("workforce_journey", journey.id) })
		.from(journey)
		.where(
			and(
				inTenant(journey),
				eq(journey.engineerId, engineerId),
				eq(journey.entryId, entryId),
				eq(journey.leg, "outbound"),
			),
		);
	const before = existing?.row;
	if (!before?.companyOrderId || !before.companySiteId)
		throw new Refused(m.orders_trip_move_unavailable());
	if (day && !day.equals(before.day)) {
		const leg = { orderId: before.companyOrderId, siteId: before.companySiteId };
		const conflict = await tx.query.workforceJourney.findFirst({
			columns: { id: true },
			where: companyLeg(engineerId, day, leg),
		});
		if (conflict) throw new Refused(m.workforce_company_duplicate());
	}
	const unlink = withTenantRefs(currentTenant().organizationId, { entryId: null });
	await saveAndLog(tx, journey, {
		type: "workforce_journey",
		label: workerName + " · " + formatDate(day ?? before.day),
		before,
		version: existing.stamp,
		values: day ? { day } : unlink,
		after: day ? { day } : { entryId: null },
	});
};

/** One outbound leg per engineer, order, day and previous stop, even before a visit is
 * recorded or after its removal. */
export const recordCompanyLeg: RecordCompanyLeg = async (
	tx,
	{ orderId, previousSiteId, entryId, day, minutes, distance },
) => {
	const { engineerId, workerName } = await asWorker();
	const label = workerName + " · " + formatDate(day);
	const [existing] = await tx
		.select({ row: journey, stamp: editVersion("workforce_journey", journey.id) })
		.from(journey)
		.where(companyLeg(engineerId, day, { orderId, siteId: previousSiteId }));
	const link = withTenantRefs(currentTenant().organizationId, { entryId: entryId ?? null });
	if (existing) {
		const { row: before, stamp } = existing;
		if (before.entryId || before.companyMinutes !== minutes || before.companyDistance !== distance)
			throw new Refused(m.workforce_company_duplicate());
		if (!entryId) return;
		// Reattach the original, including any corrections. No second travel entry.
		await saveAndLog(tx, journey, {
			type: "workforce_journey",
			label,
			before,
			version: stamp,
			values: link,
		});
		return;
	}
	await saveAndLog(tx, journey, {
		type: "workforce_journey",
		label,
		version: 0,
		values: {
			engineerId,
			day,
			leg: "outbound",
			source: "company",
			minutes,
			distance,
			companyOrderId: orderId,
			companySiteId: previousSiteId,
			companyMinutes: minutes,
			companyDistance: distance,
			...link,
		},
	});
};

export const returnLink = and(
	sameTenant(orderTimeReturn, orderTime),
	eq(orderTimeReturn.entryId, orderTime.id),
);
export const journeySchema = v.object({
	entryId: id(),
	entryVersion: hiddenInt(),
	day: date(),
	leg: v.picklist(["outbound", "back"]),
	id: v.optional(optionalId(), ""),
	version: hiddenInt(),
	skip: v.optional(v.boolean(), false),
	minutes: optionalNumber(wholeIn({ max: 1440 })),
	distance: optionalNumber(wholeIn({ max: 5000 })),
	start: v.optional(optionalTime(), ""),
	end: v.optional(optionalTime(), ""),
});
type Input = v.InferOutput<typeof journeySchema>;

function measures({ skip, minutes, distance, day, start, end }: Input) {
	if (skip)
		return { minutes: 0, distance: 0, startedAt: null, endedAt: null, source: "skipped" } as const;
	if (!!start !== !!end) throw new Refused(m.workforce_journey_times());
	const timeZone = getTimeZone();
	const startedAt = start ? day.toZonedDateTime({ timeZone, plainTime: start }).toInstant() : null;
	const endedAt = end
		? (start && end < start ? day.add({ days: 1 }) : day)
				.toZonedDateTime({ timeZone, plainTime: end })
				.toInstant()
		: null;
	if (startedAt && endedAt) {
		const elapsed = startedAt.until(endedAt).total("minutes");
		if (elapsed <= 0 || elapsed > 1440 || (minutes !== null && minutes !== elapsed))
			throw new Refused(m.workforce_journey_times());
		minutes = elapsed;
	}
	if (minutes === null && distance === null) throw new Refused(m.workforce_journey_empty());
	return { minutes, distance, startedAt, endedAt, source: "manual" } as const;
}

async function ownJourney(tx: Transaction, id: number, engineerId: number) {
	return orNotFound(
		await tx.query.workforceJourney.findFirst({
			where: and(idInTenant(journey, id), eq(journey.engineerId, engineerId)),
		}),
		m.common_error_not_found(),
	);
}

/** Travel belongs to whoever worked that day, even after dispatch assigns somebody else. */
export const saveJourney = (input: Input) =>
	db.transaction(async (tx) => {
		const { engineerId, workerName } = await asWorker();
		const { entryId, entryVersion, day, leg, id, version } = input;
		const [found] = await tx
			.select({
				day: orderTime.day,
				declared: orderTimeReturn.entryId,
			})
			.from(orderTime)
			.leftJoin(orderTimeReturn, returnLink)
			.where(and(idInTenant(orderTime, entryId), eq(orderTime.engineerId, engineerId)));
		const visit = orNotFound(found, m.common_error_not_found());
		if (!visit.day.equals(day)) throw outdated(m.common_save_changed());
		await refuseIfChanged(tx, { type: "order_time", id: entryId }, entryVersion);
		if (input.skip && (leg !== "back" || !visit.declared))
			throw new Refused(m.common_save_changed());
		const before = await tx.query.workforceJourney.findFirst({
			where: and(
				inTenant(journey),
				eq(journey.entryId, entryId),
				eq(journey.leg, leg),
				eq(journey.engineerId, engineerId),
			),
		});
		const actual = measures(input);
		// A repeated request for the same facts is a receipt, never another journey.
		if (
			before &&
			(id === null || before.id === id) &&
			actual.minutes === before.minutes &&
			actual.distance === before.distance &&
			actual.source === before.source &&
			actual.startedAt?.epochMilliseconds === before.startedAt?.epochMilliseconds &&
			actual.endedAt?.epochMilliseconds === before.endedAt?.epochMilliseconds
		)
			return;
		if ((before?.id ?? null) !== id || (!before && version))
			throw outdated(m.common_save_changed());
		await saveAndLog(tx, journey, {
			type: "workforce_journey",
			label: workerName + " · " + formatDate(day),
			before,
			version,
			values: before
				? { ...actual, day }
				: {
						...actual,
						engineerId,
						day,
						leg,
						...withTenantRefs(currentTenant().organizationId, { entryId }),
					},
		});
	});

export const removeJourney = (id: number, version: number, entryVersion?: number) =>
	db.transaction(async (tx) => {
		const { engineerId, workerName } = await asWorker();
		const actual = await ownJourney(tx, id, engineerId);
		const [visit] = actual.entryId
			? await tx
					.select({ id: orderTime.id })
					.from(orderTime)
					.where(and(idInTenant(orderTime, actual.entryId), eq(orderTime.engineerId, engineerId)))
			: [];
		if (visit && entryVersion !== undefined)
			await refuseIfChanged(tx, { type: "order_time", id: visit.id }, entryVersion);
		else if (visit || entryVersion !== undefined) throw outdated(m.common_save_changed());
		// Reset an override to the accepted Hours leg, never to the order's zero.
		if (visit && actual.companyMinutes !== null && actual.companyDistance !== null) {
			await saveAndLog(tx, journey, {
				type: "workforce_journey",
				label: workerName + " · " + formatDate(actual.day),
				before: actual,
				version,
				values: {
					source: "company",
					minutes: actual.companyMinutes,
					distance: actual.companyDistance,
					startedAt: null,
					endedAt: null,
				},
			});
			return;
		}
		await refuseIfChanged(tx, { type: "workforce_journey", id }, version);
		await deleteAndLog(journey, {
			tx,
			subject: {
				type: "workforce_journey",
				id,
				label: workerName + " · " + formatDate(actual.day),
			},
		});
	});
