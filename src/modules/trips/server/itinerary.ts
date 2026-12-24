import { and, asc } from "drizzle-orm";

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
export const itinerary = (tx: Runner, tripIds?: number[]) =>
	tx
		.select({ ...timing, position: tripStop.position, tripId: tripStop.tripId })
		.from(tripStop)
		.innerJoin(...tenantJoin(order, tripStop.orderId))
		.where(and(inTenant(tripStop), tripIds ? inList(tripStop.tripId, tripIds) : undefined))
		.orderBy(asc(tripStop.position));

export function windowOf(info: Trip, jobs: Visit[]) {
	const last = jobs.at(-1);
	const start = info.startsAt ?? jobs[0]?.scheduledFor ?? null;
	const end = info.endsAt ?? last?.scheduledUntil ?? last?.scheduledFor ?? null;
	return { start, end };
}

/** A stop without a duration occupies its starting minute. */
export function occupiedUntil(info: Trip, jobs: Visit[], end: Temporal.Instant) {
	const last = jobs.at(-1);
	return (info.endsAt || last?.scheduledUntil) && !last?.scheduledFor?.equals(end)
		? end
		: end.add({ minutes: 1 });
}

/** The time the volunteer actually saw. A move requires fresh consent. */
export function availability(info: Trip, jobs: Visit[]) {
	const { start, end } = windowOf(info, jobs);
	return [start?.toString(), end?.toString()].join("/");
}

/** A deleted stop closes recruitment until Undo puts it back. Never silently shorten the route. */
export function stateOf(
	info: Trip,
	jobs: Visit[],
	count: number,
): "open" | "full" | "closed" | "invalid" | "done" | "started" {
	if (
		info.closed ||
		!jobs.length ||
		jobs.length !== info.stopCount ||
		jobs.some((j) => j.status === "cancelled")
	)
		return "closed";
	if (jobs.every((j) => j.status === "completed" || j.status === "invoiced")) return "done";
	if (jobs.some((j) => j.status !== "scheduled" && j.status !== "quote")) return "started";
	const { start, end } = windowOf(info, jobs);
	if (
		!start ||
		!end ||
		Temporal.Instant.compare(start, end) > 0 ||
		jobs.some(
			(j) =>
				!j.scheduledFor ||
				Temporal.Instant.compare(j.scheduledFor, start) < 0 ||
				Temporal.Instant.compare(j.scheduledUntil ?? j.scheduledFor, end) > 0,
		)
	)
		return "invalid";
	return count >= info.required ? "full" : "open";
}
