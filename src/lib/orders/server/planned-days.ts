import { and, ne } from "drizzle-orm";

import { dayOf, monthGrid } from "#lib/dates.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { inDays } from "#lib/server/lists/index.ts";

/**
 * How many of the orders the viewer may read are planned on each day of `day`'s month, and of the
 * weeks it starts and ends in, but the cancelled ones: the `counts` of a `<MonthCalendar>`.
 */
export async function plannedPerDay(day: Temporal.PlainDate) {
	const planned = await db
		.select({ at: order.scheduledFor })
		.from(order)
		.where(
			and(
				await visibleOrNone("order"),
				inDays(order.scheduledFor, [monthGrid(day).range]),
				ne(order.status, "cancelled"),
			),
		);
	const byDay = Map.groupBy(planned, ({ at }) => dayOf(at!).toString());
	return [...byDay].map(([on, { length }]) => ({ on, count: length }));
}
