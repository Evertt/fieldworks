import { index, integer, uniqueIndex } from "drizzle-orm/sqlite-core";

import { day, tenantRef, tenantTable } from "#lib/server/db/columns.ts";
import { engineer, order } from "#lib/server/db/schema.ts";

/** Dispatch sequence only. Assignments, appointment times and permissions belong to the order. */
export const scheduleStop = tenantTable(
	"schedule_stop",
	{
		engineerId: integer("engineer_id").notNull(),
		orderId: integer("order_id").notNull(),
		day: day("day").notNull(),
		position: integer("position").notNull(),
	},
	(t) => [
		tenantRef(t, t.orderId, order, { onDelete: "cascade" }),
		tenantRef(t, t.engineerId, engineer, { onDelete: "cascade" }),
		// A job of several days has a place in each day's sequence.
		uniqueIndex("schedule_stop_worker_order_day").on(
			t.organizationId,
			t.engineerId,
			t.orderId,
			t.day,
		),
		index("schedule_stop_order").on(t.organizationId, t.orderId),
	],
);
