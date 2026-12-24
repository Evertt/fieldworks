import { and, eq, gte, lt } from "drizzle-orm";
import * as v from "valibot";

import { startOfDay } from "#lib/dates.ts";
import { orderTypes } from "#lib/models.ts";
import { yearBounds } from "#lib/schema.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { customer, engineer, order } from "#lib/server/db/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { busiest, perEngineer, perMonth, perType } from "./statistics.ts";

/** The orders made in `year` (in the user's time zone), added up; of one `type`, or of all. */
export const getOrderStatistics = forMembers.query(
	v.object({
		year: v.pipe(v.number(), v.integer(), v.minValue(yearBounds.min), v.maxValue(yearBounds.max)),
		type: v.nullable(v.picklist(orderTypes)),
	}),
	async ({ year, type }) => {
		const first = new Temporal.PlainDate(year, 1, 1);
		const orders = await db
			.select({
				type: order.type,
				status: order.status,
				createdAt: order.createdAt,
				completedAt: order.completedAt,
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
					gte(order.createdAt, startOfDay(first)),
					lt(order.createdAt, startOfDay(first.add({ years: 1 }))),
					type ? eq(order.type, type) : undefined,
				),
			);
		return {
			total: orders.length,
			months: perMonth(orders, year),
			types: perType(orders),
			customers: busiest(orders),
			engineers: perEngineer(orders),
		};
	},
);
