import { and, eq, gte, lt, sql } from "drizzle-orm";
import * as v from "valibot";

import { startOfDay } from "#lib/dates.ts";
import { orderTypes } from "#lib/models.ts";
import { yearBounds } from "#lib/schema.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { customer, engineer, order } from "#lib/server/db/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { yearStatistics } from "./statistics.ts";

/** The orders made in `year` (in the user's time zone), added up; of one `type`, or of all. */
export const getOrderStatistics = forMembers.query(
	v.object({
		year: v.pipe(v.number(), v.integer(), v.minValue(yearBounds.min), v.maxValue(yearBounds.max)),
		type: v.nullable(v.picklist(orderTypes)),
	}),
	async ({ year, type }) => {
		const first = new Temporal.PlainDate(year, 1, 1);
		const statistics = yearStatistics(year);
		const batch = 2000;
		let cursor: { createdAt: number; id: number } | undefined;
		const from = startOfDay(first),
			until = startOfDay(first.add({ years: 1 }));
		for (;;) {
			const orders = await db
				.select({
					type: order.type,
					status: order.status,
					id: order.id,
					createdAt: sql<number>`${order.createdAt}`,
					customerId: order.customerId,
					engineerId: order.engineerId,
					completedAt: sql<number | null>`${order.completedAt}`,
					laborHours: order.laborHours,
					customer: customer.name,
					engineer: engineer.name,
				})
				.from(order)
				.innerJoin(...tenantJoin(customer, order.customerId))
				.leftJoin(...tenantJoin(engineer, order.engineerId))
				.where(
					and(
						inTenant(order),
						gte(order.createdAt, from),
						lt(order.createdAt, until),
						cursor
							? sql`(${order.createdAt},${order.id}) > (${cursor.createdAt},${cursor.id})`
							: undefined,
						type ? eq(order.type, type) : undefined,
					),
				)
				.orderBy(order.createdAt, order.id)
				.limit(batch);
			for (const row of orders) statistics.add(row);
			if (orders.length < batch) break;
			cursor = orders[orders.length - 1];
		}
		return statistics.result();
	},
);
