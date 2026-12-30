import { and, desc, eq, gt, isNull, lt, ne } from "drizzle-orm";

import { currentDay, dayOf } from "#lib/dates.ts";
import { isDoneOrder } from "#lib/models.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import {
	currentTenant,
	inTenant,
	noteOwner,
	engineerOrders,
	engineersOwn,
	sameTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { activity, customer, customerSite, order, orderTime } from "#lib/server/db/schema.ts";
import { readDepots } from "#lib/server/depots.ts";
import { Refused } from "#lib/server/refused.ts";

import { appointment } from "../appointment.ts";
import { meetingSite } from "../time/journey.ts";
import type { TimeInput } from "../time/time.ts";
import { engineerWorksOn } from "./crew.ts";
import { findEngineerOrder } from "./field.ts";
import { companyLegWriter, travelPolicy } from "./hooks.ts";
import { visitOf } from "./time.ts";
import { workSitesOf } from "./work-record.ts";

type VisitOrder = Pick<typeof order.$inferSelect, "id" | "scheduledFor" | "scheduledUntil">;

/** A completion by someone else is insufficient. Use this engineer's own timed work. */
async function previousWork(runner: Runner, orderId: number, day: Temporal.PlainDate) {
	return runner
		.select({
			id: order.id,
			name: customer.name,
			status: order.status,
			scheduledFor: order.scheduledFor,
			scheduledUntil: order.scheduledUntil,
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

/** The same authorized candidates for the picker, an estimate and a confirmed distance. */
async function journeySites(
	orderId: number,
	day: Temporal.PlainDate,
	withPrevious = true,
	tx?: Transaction,
) {
	const runner = tx ?? db;
	const recent = withPrevious ? await previousWork(runner, orderId, day) : [];
	const last = recent.find(
		(entry) => entry.workEnd && entry.minutes > 0 && isDoneOrder(entry.status) && entry.completedAt,
	);
	// A later stop, tied finish or untimed drive leaves the prior customer as a shortcut only.
	const conflict = recent.some(
		(entry) =>
			entry !== last && (!entry.workEnd || (last?.workEnd && entry.workEnd >= last.workEnd)),
	);
	const places = await workSitesOf(last ? [orderId, last.id] : [orderId], tx);
	const current = places.get(orderId);
	const prior = last && (await engineerWorksOn(last, day, runner)) && places.get(last.id);
	const previous = prior && meetingSite(prior.sites, prior.chosenSiteId);
	const sites = current?.sites ?? [];
	const ids = sites.map((s) => s.id);
	if (previous) ids.push(previous.id);
	const pins = await runner
		.select({
			id: customerSite.id,
			latitude: customerSite.latitude,
			longitude: customerSite.longitude,
		})
		.from(customerSite)
		.where(and(await visibleOrNone("site"), inList(customerSite.id, ids)));
	return { current, previous, last, conflict, sites, pins };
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

export async function journeyDetails(job: VisitOrder, day: Temporal.PlainDate) {
	const orderId = job.id;
	const [{ current, previous, last, conflict, sites, pins }, visit, eligible] = await Promise.all([
		journeySites(orderId, day),
		visitOf({ id: orderId, completedAt: null }),
		engineerWorksOn(job, day),
	]);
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
	const end = last?.workEnd && appointment(day, last.workEnd);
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
		eligible,
		travelPolicy: eligible ? await travelPolicy(db) : undefined,
		sites: sites.map(location),
		meetingId: current?.chosenSiteId ?? null,
		ambiguous: current?.ambiguous ?? false,
		previous: previous && last ? { name: last.name, site: location(previous), likely } : null,
	};
}

/** A review describes a previous stop, never permission to write to that stop. */
export async function allocateOutbound(tx: Transaction, input: TimeInput) {
	const {
		travelPolicy: expected,
		previousSiteId,
		day,
		orderId,
		travelToMinutes: minutes,
		distanceTo: distance,
	} = input;
	if (!minutes && !distance) return;
	if (expected === "other" && !previousSiteId) return { allocation: "order" as const };
	const policy = await travelPolicy(tx);
	// Installed clients cannot identify a previous stop. Preserve the submitted charge
	// and tell the office the journey still needs classification.
	if (!expected && !previousSiteId)
		return policy === "hours" ? { allocation: "review" as const } : undefined;
	if (policy !== expected || !day.equals(currentDay()) || !previousSiteId)
		throw new Refused(m.orders_trip_changed());
	const job = await findEngineerOrder(tx, { id: orderId }, "time");
	const { previous, pins } = await journeySites(orderId, day, true, tx);
	if (
		!(await engineerWorksOn(job, day, tx)) ||
		!previous ||
		previous.id !== previousSiteId ||
		!pins.some((pin) => pin.id === previousSiteId)
	)
		throw new Refused(m.orders_trip_changed());
	if (policy === "order") return { allocation: policy };
	const writer = companyLegWriter();
	if (!writer) throw new Refused(m.orders_trip_changed());
	return {
		allocation: policy,
		record: (entryId?: number) =>
			writer.record(tx, { orderId, previousSiteId, entryId, day, minutes, distance }),
	};
}

/** One leg: to the meeting site from a depot or the previous stop, or from the site back to a depot. */
export type JourneySelection = { orderId: number; siteId: number } & (
	| { fromDepot: number }
	| { previousSiteId: number }
	| { toDepot: number }
);

interface BusinessPoint {
	kind: "site" | "depot";
	id: number;
	address: string;
	latitude: number | null;
	longitude: number | null;
}

/** A directional version of a pair of business places. Never store their pins or addresses. */
async function between(from?: BusinessPoint, to?: BusinessPoint) {
	if (!from || !to || (from.kind === to.kind && from.id === to.id)) return null;
	if (
		from.latitude !== null &&
		from.longitude !== null &&
		from.latitude === to.latitude &&
		from.longitude === to.longitude
	)
		return null;
	const bytes = new TextEncoder().encode(JSON.stringify([noteOwner(), from, to]));
	const version = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("base64url");
	return { from, to, key: `${from.kind}:${from.id}:${to.kind}:${to.id}:${version}` };
}

/** Re-reads the selected leg in the transaction that checked the engineer's assignment: undefined
 * if they don't work on the order today, null if there's no such leg. */
export async function journeyLeg(tx: Transaction, selection: JourneySelection) {
	const { orderId, siteId } = selection;
	const afterVisit = "previousSiteId" in selection;
	const day = currentDay();
	const job = await findEngineerOrder(tx, { id: orderId }, "time");
	if (!(await engineerWorksOn(job, day, tx))) return;
	const [{ sites, previous, pins }, bases] = await Promise.all([
		journeySites(orderId, day, afterVisit, tx),
		afterVisit ? [] : readDepots(tx),
	]);
	const depot = (id: number): BusinessPoint | undefined => {
		const row = bases.find((place) => place.id === id);
		if (row)
			return {
				kind: "depot",
				id: row.id,
				address: row.address,
				latitude: row.latitude,
				longitude: row.longitude,
			};
	};
	const site = (place?: (typeof sites)[number]): BusinessPoint | undefined => {
		const pin = pins.find((point) => point.id === place?.id);
		if (!place || !pin) return;
		const { address, postalCode, city, country } = place;
		return { kind: "site", ...pin, address: JSON.stringify([address, postalCode, city, country]) };
	};
	const meeting = site(sites.find((place) => place.id === siteId));
	if ("toDepot" in selection) return between(meeting, depot(selection.toDepot));
	if ("fromDepot" in selection) return between(depot(selection.fromDepot), meeting);
	if (!previous || previous.id !== selection.previousSiteId) return null;
	return between(site(previous), meeting);
}

/** Called after orderToTime authorizes this engineer. A stale selection costs only the sample. */
export async function validatedLegKey(
	tx: Transaction,
	orderId: number,
	direction: "outbound" | "back",
	key: string,
) {
	const match = /^(site|depot):(\d{1,16}):(site|depot):(\d{1,16}):[\w-]{43}$/.exec(key);
	if (!match) return null;
	const [, kind, from, , to] = match;
	const outbound = { orderId, siteId: Number(to) };
	const selection: JourneySelection =
		direction === "back"
			? { orderId, siteId: Number(from), toDepot: Number(to) }
			: kind === "depot"
				? { ...outbound, fromDepot: Number(from) }
				: { ...outbound, previousSiteId: Number(from) };
	const leg = await journeyLeg(tx, selection);
	return leg?.key === key ? key : null;
}

/** Fresh matching candidates for the active engineer. A command keeps even the
 * business pins out of the webview's offline query cache. No device position is sent. */
export async function travelPins(job: VisitOrder, action: "depart" | "start") {
	const day = currentDay();
	if (!(await engineerWorksOn(job, day))) return [];
	const { sites, previous, pins } = await journeySites(job.id, day, action === "depart");
	const candidates: {
		kind: "depot" | "previous" | "site";
		id: number;
		latitude: number;
		longitude: number;
	}[] = [];
	function add(
		kind: "depot" | "previous" | "site",
		{ id, latitude, longitude }: { id: number; latitude: number | null; longitude: number | null },
	) {
		if (latitude !== null && longitude !== null) candidates.push({ kind, id, latitude, longitude });
	}
	if (action === "start") {
		for (const pin of pins) if (sites.some((site) => site.id === pin.id)) add("site", pin);
	} else {
		for (const depot of await readDepots()) add("depot", depot);
		for (const pin of pins) if (previous && previous.id === pin.id) add("previous", pin);
	}
	return candidates;
}
