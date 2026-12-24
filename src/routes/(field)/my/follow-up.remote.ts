import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { getTimeZone } from "#lib/dates.ts";
import { orderTypes } from "#lib/models.ts";
import {
	createOrders,
	findEngineerOrder,
	requestOrder,
	requiredOrderTypes,
	unitIdsOf,
} from "#lib/orders/server/index.ts";
import { date, id, text, textMax, time } from "#lib/schema.ts";
import { asWorker, currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { equipment, order, orderRequest, orderTypeSetting } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";

import { getMyWork } from "./portal.remote.ts";

async function source(tx: Transaction, kind: "unit" | "order", id: number) {
	if (kind === "unit") {
		const { customerId } = orNotFound(
			await tx
				.select({ customerId: equipment.customerId })
				.from(equipment)
				.where(idInTenant(equipment, id)),
			m.orders_unknown_customer(),
		);
		return { customerId, units: [id] };
	}
	await findEngineerOrder(tx, { id });
	const [job] = await tx
		.select({ customerId: order.customerId })
		.from(order)
		.where(idInTenant(order, id));
	return { customerId: job.customerId, units: (await unitIdsOf([id], tx)).get(id) };
}

export const followUp = forEngineers.form(
	v.object({
		id: id(),
		kind: v.picklist(["order", "unit"]),
		type: v.picklist(orderTypes),
		description: v.pipe(text(m.orders_description_required), textMax(2000)),
		day: v.optional(date()),
		time: v.optional(time()),
	}),
	async ({ id, kind, type, description, day, time }) => {
		const result = await db.transaction(async (tx) => {
			const draft = { ...(await source(tx, kind, id)), type, description };
			const [policy] = await tx
				.select()
				.from(orderTypeSetting)
				.where(and(inTenant(orderTypeSetting), eq(orderTypeSetting.type, type)));
			if (policy?.hidden && !requiredOrderTypes(currentTenant().modules).has(type))
				throw new Refused(m.orders_type_hidden_refused());
			if (!day && !time) return requestOrder(tx, { ...draft, via: "field" });
			if (!policy?.selfPlan || !day || !time) throw new Refused(m.orders_plan_denied());
			const { engineerId } = await asWorker();
			const scheduledFor = day
				.toZonedDateTime({ timeZone: getTimeZone(), plainTime: time })
				.toInstant();
			const [made] = await createOrders(tx, [
				{ ...draft, engineerId, scheduledFor, status: "scheduled" },
			]);
			// Keep the office's reports bell, without triggering intermediate acceptance automations.
			const { organizationId, user } = currentTenant();
			await tx.insert(orderRequest).values({
				organizationId,
				orderId: made.id,
				via: "field",
				userId: user.id,
				reporterName: user.name,
				decidedBy: user.id,
				decidedAt: Temporal.Now.instant(),
			});
			return made;
		});
		if (day) void getMyWork().refresh();
		return result.number;
	},
);
