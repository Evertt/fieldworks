/** Accepting a report on the planning assistant's proposal (`./triage.ts`), once a planner ticked it. */
import { db } from "#lib/server/db/index.ts";

import { type OrderPlan, transitionOrder } from "./lifecycle.ts";
import { orderByNumber } from "./lookup.ts";

/** Accepts the tenant's order `number`, planned as proposed; refused as `transitionOrder()` does. */
export async function acceptProposal(number: string, plan: Omit<OrderPlan, "id">) {
	const { id } = await orderByNumber(number);
	await db.transaction((tx) => transitionOrder(tx, { verb: "accept", id, plan }));
}
