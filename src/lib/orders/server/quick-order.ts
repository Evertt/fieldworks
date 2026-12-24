/** An order made in a few fields, for a customer who calls (the planner's pages for a phone). */
import { getTimeZone } from "#lib/dates.ts";
import type { OrderPriority, OrderType } from "#lib/models.ts";
import { db } from "#lib/server/db/index.ts";
import { Refused } from "#lib/server/refused.ts";

import { offeredOrderTypes } from "../types.ts";
import { createOrders } from "./creation.ts";
import { orderCommitted } from "./hooks.ts";
import { assigneeProblem } from "./order-changes.ts";
import { tenantOrderTypes } from "./types.ts";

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
	if (!offeredOrderTypes(tenantOrderTypes()).includes(draft.type))
		throw new Refused({ path: ["type"], message: m.orders_type_hidden_refused() });
	const [{ number }] = await db.transaction(async (tx) => {
		if (draft.engineerId) {
			const problem = await assigneeProblem(draft.engineerId, tx);
			if (problem) throw new Refused({ path: ["engineerId"], message: problem });
		}
		return createOrders(tx, [
			{
				...draft,
				units: equipmentId ? [equipmentId] : [],
				status: day ? "scheduled" : "quote",
				scheduledFor: day
					? day.toZonedDateTime({ timeZone: getTimeZone(), plainTime: time ?? "08:00" }).toInstant()
					: null,
			},
		]);
	});
	orderCommitted({ number });
	return number;
}
