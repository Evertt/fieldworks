import { and, sql } from "drizzle-orm";

import { roundCents } from "#lib/amounts.ts";
import { formatMinutes, formatNumber } from "#lib/i18n/format.ts";
import type { OrderCost, OrderFacts } from "#lib/orders/extensions.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { orderTime as time } from "#lib/server/db/schema.ts";

import { chargeSettings } from "./schema.ts";

/** Sum each quantity across the crew before rounding. Extra is a premium on paid labour. */
export async function serviceCharges({ orders, items }: { orders: OrderFacts[]; items: boolean }) {
	const result = new Map<number, OrderCost>();
	const [rate] = await db.select().from(chargeSettings).where(inTenant(chargeSettings));
	if (!rate || !(rate.travel || rate.distance || rate.extra || rate.callOut)) return result;
	const totals = await db
		.select({
			id: time.orderId,
			travel: sql<number>`sum(${time.travelToMinutes} + ${time.travelBackMinutes})`,
			distance: sql<number>`sum(${time.distanceTo} + ${time.distanceBack})`,
			extra: sql<number>`sum(${time.extraMinutes})`,
		})
		.from(time)
		.where(
			and(
				inTenant(time),
				inList(
					time.orderId,
					orders.map((o) => o.id),
				),
			),
		)
		.groupBy(time.orderId);
	for (const row of totals) {
		const cost: OrderCost = { label: m.charges_title(), amount: 0 };
		const add = (
			key: "travel" | "distance" | "extra" | "callOut",
			units: number,
			label: () => string,
			quantity: () => string,
		) => {
			const unitPrice = rate[key];
			const amount = roundCents(
				(units * unitPrice) / (key === "travel" || key === "extra" ? 60 : 1),
			);
			if (!amount) return;
			cost.amount += amount;
			if (items)
				(cost.items ??= []).push({ key, label: label(), quantity: quantity(), unitPrice, amount });
		};
		add("travel", row.travel, m.charges_travel, () => formatMinutes(row.travel));
		add("distance", row.distance, m.charges_distance, () =>
			m.charges_km({ distance: formatNumber(row.distance) }),
		);
		add("callOut", 1, m.charges_call_out, m.charges_once);
		add("extra", row.extra, m.charges_extra, () => formatMinutes(row.extra));
		if (cost.amount) result.set(row.id, cost);
	}
	return result;
}
