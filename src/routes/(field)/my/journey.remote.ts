import { and, desc, eq, gt, isNull, lt, ne } from "drizzle-orm";

import { currentDay, dayOf, getTimeZone } from "#lib/dates.ts";
import { isDoneOrder } from "#lib/models.ts";
import { meetingSite, type Journey } from "#lib/orders/index.ts";
import { findEngineerOrder, visitOf, workSitesOf } from "#lib/orders/server/index.ts";
import { routeEndpoints } from "#lib/portal/extensions.ts";
import { id } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import {
	currentTenant,
	engineerOrders,
	engineersOwn,
	inTenant,
	sameTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { activity, customer, customerSite, order, orderTime } from "#lib/server/db/schema.ts";
import { readDepots } from "#lib/server/depots.ts";
import { collect } from "#lib/server/extensions.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";

/** A completion by someone else is insufficient. Use this engineer's own timed work. */
async function previousWork(orderId: number, day: Temporal.PlainDate) {
	return db
		.select({
			id: order.id,
			name: customer.name,
			status: order.status,
			minutes: orderTime.workMinutes,
			completedAt: order.completedAt,
			workEnd: orderTime.workEnd,
			back: orderTime.travelBackMinutes,
			distanceBack: orderTime.distanceBack,
		})
		.from(orderTime)
		.innerJoin(order, and(eq(order.id, orderTime.orderId), sameTenant(order, orderTime)))
		.innerJoin(...tenantJoin(customer, order.customerId))
		.where(
			and(
				await visibleOrNone("order_time"),
				await engineerOrders(),
				await engineersOwn(orderTime.engineerId),
				ne(order.id, orderId),
				eq(orderTime.day, day),
			),
		)
		.orderBy(desc(orderTime.workEnd), desc(orderTime.id));
}

/** A stop without a time entry can still rule out a direct journey. */
async function stoppedBetween(
	prior: number,
	current: number,
	end: Temporal.Instant,
	departure: Temporal.Instant,
) {
	const [event] = await db
		.select({ id: activity.id })
		.from(activity)
		.where(
			and(
				inTenant(activity),
				eq(activity.userId, currentTenant().user.id),
				eq(activity.subjectType, "order"),
				ne(activity.subjectId, String(prior)),
				ne(activity.subjectId, String(current)),
				inList(activity.action, ["departed", "work_started"]),
				isNull(activity.undoneAt),
				gt(activity.createdAt, end),
				lt(activity.createdAt, departure),
			),
		)
		.limit(1);
	return !!event;
}

/** Optional, fresh when the time sheet opens. No private addresses or coordinates in the draft. */
export const getMyJourney = forEngineers.query(id(), async (orderId): Promise<Journey> => {
	await findEngineerOrder(db, { id: orderId }, "time");
	const day = currentDay();
	const [depots, links, recent, visit] = await Promise.all([
		readDepots(),
		collect(routeEndpoints, { orderId, day }),
		previousWork(orderId, day),
		visitOf({ id: orderId, completedAt: null }),
	]);
	const last = recent.find(
		(entry) => entry.workEnd && entry.minutes > 0 && isDoneOrder(entry.status) && entry.completedAt,
	);
	// A later stop, tied finish or untimed drive leaves the prior customer as a shortcut only.
	const conflict = recent.some(
		(entry) =>
			entry !== last && (!entry.workEnd || (last?.workEnd && entry.workEnd >= last.workEnd)),
	);
	const places = await workSitesOf(last ? [orderId, last.id] : [orderId]);
	const current = places.get(orderId);
	const prior = last && places.get(last.id);
	const previous = prior && meetingSite(prior.sites, prior.chosenSiteId);
	const sites = current?.sites ?? [];
	const ids = sites.map((s) => s.id);
	if (previous) ids.push(previous.id);
	const pins = await db
		.select({
			id: customerSite.id,
			latitude: customerSite.latitude,
			longitude: customerSite.longitude,
		})
		.from(customerSite)
		.where(and(await visibleOrNone("site"), inList(customerSite.id, ids)));
	const pinned = new Set(
		pins
			.filter(
				({ latitude, longitude }) =>
					latitude !== null &&
					longitude !== null &&
					Math.abs(latitude) <= 90 &&
					Math.abs(longitude) <= 180,
			)
			.map((row) => row.id),
	);
	const location = ({ id, name, address, city }: (typeof sites)[number]) => ({
		id,
		name,
		address: [address, city].filter(Boolean).join(", "),
		pinned: pinned.has(id),
	});
	// Short handover at the previous customer. A longer gap is just a shortcut.
	const departure = visit.departedAt;
	const end =
		last?.workEnd &&
		day.toZonedDateTime({ timeZone: getTimeZone(), plainTime: last.workEnd }).toInstant();
	const gap = departure && end ? end.until(departure).total("minutes") : null;
	const likely = !!(
		last?.completedAt &&
		departure &&
		dayOf(departure).equals(day) &&
		dayOf(last.completedAt).equals(day) &&
		Temporal.Instant.compare(last.completedAt, departure) <= 0 &&
		gap !== null &&
		gap >= 0 &&
		gap <= 30 &&
		!last.back &&
		!last.distanceBack &&
		!conflict &&
		end &&
		!(await stoppedBetween(last.id, orderId, end, departure))
	);
	return {
		day,
		sites: sites.map(location),
		meetingId: current?.chosenSiteId ?? null,
		ambiguous: current?.ambiguous ?? false,
		depots: depots.map(({ id, name, address }) => ({ id, name, address })),
		trip: links.find((link) => link !== null) ?? null,
		previous: previous ? { name: last.name, site: location(previous), likely } : null,
	};
});
