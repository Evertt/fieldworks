import { and, eq } from "drizzle-orm";

import { getTimeZone } from "#lib/dates.ts";
import type { OrderType } from "#lib/models.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import {
	asWorker,
	currentTenant,
	engineerOrder,
	engineerOrderNotFound,
	idInTenant,
	inTenant,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { equipment, order, orderRequest, orderTypeSetting } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { requestOrder } from "./acceptance.ts";
import { createOrders } from "./creation.ts";
import { requiredOrderTypes } from "./types.ts";
import { unitIdsOf } from "./units.ts";
async function source(tx: Transaction, kind: "unit" | "order", id: number) {
	if (kind === "unit") {
		const { customerId } = orNotFound(
			await tx
				.select({ customerId: equipment.customerId })
				.from(equipment)
				.where(and(idInTenant(equipment, id), await visibleOrNone("equipment"))),
			m.orders_unknown_customer(),
		);
		return { customerId, units: [id] };
	}

	const [job] = await tx
		.select({ customerId: order.customerId })
		.from(order)
		.where(await engineerOrder({ id }));
	if (!job) engineerOrderNotFound({ id });
	return { customerId: job.customerId, units: (await unitIdsOf([id], tx)).get(id) };
}

export function createFollowUp({
	id,
	kind,
	type,
	description,
	day,
	time,
}: {
	id: number;
	kind: "unit" | "order";
	type: OrderType;
	description: string;
	day?: Temporal.PlainDate;
	time?: string;
}) {
	return db.transaction(async (tx) => {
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
}
