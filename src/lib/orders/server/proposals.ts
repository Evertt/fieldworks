/** Accepting a report on the planning assistant's proposal (`./triage.ts`), once a planner ticked it. */
import { db } from "#lib/server/db/index.ts";

import { type OrderPlan, transitionOrder } from "./lifecycle.ts";
import { orderByNumber } from "./lookup.ts";
import { awayBetween, bookings } from "./slots.ts";

/** Accepts the tenant's order `number`, planned as proposed; refused as `transitionOrder()` does. */
export async function acceptProposal(number: string, plan: Omit<OrderPlan, "id">) {
	const { id } = await orderByNumber(number);
	const { engineerId, day, time } = plan;
	if (!engineerId || (await awayBetween(day, day))(engineerId, day))
		throw new Error("Engineer unavailable");
	await db.transaction(async (tx) => {
		const available = await bookings(day, day, tx);
		if (!available(engineerId, day, Temporal.Now.instant()).times.includes(time))
			throw new Error("Slot unavailable");
		return transitionOrder(tx, { verb: "accept", id, plan });
	});
}
