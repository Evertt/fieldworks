/** An order made in a few fields, for a customer who calls (the planner's pages for a phone). */
import { getTimeZone } from "#lib/dates.ts";
import type { OrderPriority, OrderType } from "#lib/models.ts";
import { db } from "#lib/server/db/index.ts";
import { Refused } from "#lib/server/refused.ts";

import { createOrders } from "./creation.ts";
import { orderCommitted } from "./hooks.ts";

/**
 * Makes it and answers its number: a quote, or, with a day, planned at once. Refuses an engineer
 * without a day, and what `createOrders()` does.
 */
export async function quickOrder({
	equipmentId,
	day,
	time,
	...draft
}: {
	customerId: number;
	equipmentId: number | null;
	type: OrderType;
	priority: OrderPriority;
	description: string;
	engineerId: number | null;
	day: Temporal.PlainDate | null;
	time: string | null;
}) {
	if (!day && (draft.engineerId || time)) {
		throw new Refused({ path: ["day"], message: m.orders_accept_day_required() });
	}
	const [{ number }] = await db.transaction((tx) =>
		createOrders(tx, [
			{
				...draft,
				units: equipmentId ? [equipmentId] : [],
				status: day ? "scheduled" : "quote",
				scheduledFor: day
					? day.toZonedDateTime({ timeZone: getTimeZone(), plainTime: time ?? "08:00" }).toInstant()
					: null,
			},
		]),
	);
	orderCommitted({ number });
	return number;
}
