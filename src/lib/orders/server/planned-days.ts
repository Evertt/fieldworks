import { and, ne } from "drizzle-orm";

import { monthGrid } from "#lib/dates.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";

import { daysOf, inSpan, jobSpan } from "../appointment.ts";
import { plannedOn } from "./work-days.ts";

/**
 * How many of the orders the viewer may read are planned on each day (a job of several on each of its own) of `day`'s month, and of the
 * weeks it starts and ends in, but the cancelled ones: the `counts` of a `<MonthCalendar>`.
 */
export async function plannedPerDay(day: Temporal.PlainDate) {
	const { range } = monthGrid(day);
	const shown = {
		from: Temporal.PlainDate.from(range.from),
		until: Temporal.PlainDate.from(range.to),
	};
	const planned = await db
		.select({ from: order.scheduledFor, until: order.scheduledUntil })
		.from(order)
		.where(and(await visibleOrNone("order"), plannedOn(shown), ne(order.status, "cancelled")));
	const days = planned
		.flatMap(({ from, until }) => daysOf(jobSpan(from!, until)))
		.filter((each) => inSpan(shown, each));
	const byDay = Map.groupBy(days, (each) => each.toString());
	return [...byDay].map(([on, { length }]) => ({ on, count: length }));
}
