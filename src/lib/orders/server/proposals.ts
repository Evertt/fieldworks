import { db } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { type OrderPlan, transitionOrder } from "./lifecycle.ts";
import { orderByNumber } from "./lookup.ts";
import { bookings } from "./slots.ts";

/** Accepts the tenant's order `number`, planned as proposed; refused as `transitionOrder()` does. */
export async function acceptProposal(number: string, plan: Omit<OrderPlan, "id">) {
	await db.transaction(async (tx) => {
		const { id } = await orderByNumber(number, { id: order.id }, tx);
		const { engineerId, day, time } = plan;
		if (!engineerId) throw new Refused(m.orders_slot_unavailable());
		const available = await bookings(day, day, [engineerId], tx);
		if (!available(engineerId, day, Temporal.Now.instant()).times.includes(time))
			throw new Refused(m.orders_slot_unavailable());
		return transitionOrder(tx, { verb: "accept", id, plan });
	});
}
