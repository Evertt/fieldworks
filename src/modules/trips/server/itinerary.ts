import { and, asc } from "drizzle-orm";

import { later } from "#lib/dates.ts";
import { jobEnd } from "#lib/orders/index.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import type { Runner } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { order } from "#lib/server/db/schema.ts";

import { tripStop, type trip } from "./schema.ts";

export type Trip = typeof trip.$inferSelect;
export const timing = {
	id: order.id,
	status: order.status,
	scheduledFor: order.scheduledFor,
	scheduledUntil: order.scheduledUntil,
};
type Visit = Pick<typeof order.$inferSelect, keyof typeof timing>;
export const itinerary = (tx: Runner, tripIds: number[]) =>
	tx
		.select({ ...timing, position: tripStop.position, tripId: tripStop.tripId })
		.from(tripStop)
		.innerJoin(...tenantJoin(order, tripStop.orderId))
		.where(and(inTenant(tripStop), inList(tripStop.tripId, tripIds)))
		.orderBy(asc(tripStop.position));

export function windowOf(info: Trip, jobs: Visit[]) {
	const last = jobs.at(-1);
	const start = info.startsAt ?? jobs[0]?.scheduledFor ?? null;
	const finish = last?.scheduledFor ? jobEnd(last.scheduledFor, last.scheduledUntil) : null;
	const end = info.endsAt && finish ? later(info.endsAt, finish) : (info.endsAt ?? finish);
	return { start, end };
}

/** The time the volunteer actually saw. A move requires fresh consent. */
export function availability(info: Trip, jobs: Visit[]) {
	const { start, end } = windowOf(info, jobs);
	return [start?.toString(), end?.toString()].join("/");
}

/** Closing sign-ups preserves the route. Losing a stop does not. */
export function intact(info: Trip, jobs: Visit[]) {
	return (
		jobs.length > 0 && jobs.length === info.stopCount && !jobs.some((j) => j.status === "cancelled")
	);
}

export function fitsWindow(info: Trip, jobs: Visit[]) {
	const { start, end } = windowOf(info, jobs);
	const until = info.endsAt ?? end;
	if (!start || !until || Temporal.Instant.compare(start, until) > 0) return false;
	return jobs.every(
		(j) =>
			j.scheduledFor &&
			Temporal.Instant.compare(j.scheduledFor, start) >= 0 &&
			Temporal.Instant.compare(j.scheduledUntil ?? j.scheduledFor, until) <= 0,
	);
}

/** A deleted stop closes recruitment until Undo puts it back. Never silently shorten the route. */
export function stateOf(
	info: Trip,
	jobs: Visit[],
	count: number,
): "open" | "full" | "closed" | "invalid" | "done" | "started" {
	if (info.closed || !intact(info, jobs)) return "closed";
	if (jobs.every((j) => j.status === "completed" || j.status === "invoiced")) return "done";
	if (jobs.some((j) => j.status !== "scheduled" && j.status !== "quote")) return "started";
	if (!fitsWindow(info, jobs)) return "invalid";
	return count >= info.required ? "full" : "open";
}
