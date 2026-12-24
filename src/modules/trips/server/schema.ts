import { index, integer, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { moment, tenantRef, tenantTable } from "#lib/server/db/columns.ts";
import { engineer, order } from "#lib/server/db/schema.ts";

export const trip = tenantTable(
	"trip",
	{
		description: text("description").notNull(),
		required: integer("required").notNull(),
		stopCount: integer("stop_count").notNull(),
		startsAt: moment("starts_at"),
		endsAt: moment("ends_at"),
		startPlace: text("start_place"),
		endPlace: text("end_place"),
		closed: integer("closed", { mode: "boolean" }).notNull().default(false),
	},
	() => [],
	{ referenced: true },
);

export const tripStop = tenantTable(
	"trip_stop",
	{
		tripId: integer("trip_id").notNull(),
		orderId: integer("order_id").notNull(),
		position: integer("position").notNull(),
	},
	(t) => [
		tenantRef(t, t.tripId, trip, { onDelete: "cascade" }),
		tenantRef(t, t.orderId, order, { onDelete: "cascade" }),
		uniqueIndex("trip_stop_sequence").on(t.organizationId, t.tripId, t.position),
		uniqueIndex("trip_stop_job").on(t.organizationId, t.tripId, t.orderId),
		index("trip_stop_order").on(t.organizationId, t.orderId),
	],
);

export const tripOffer = tenantTable(
	"trip_offer",
	{
		tripId: integer("trip_id").notNull(),
		engineerId: integer("engineer_id").notNull(),
		availability: text("availability"),
		accepted: integer("accepted", { mode: "boolean" }).notNull().default(false),
	},
	(t) => [
		tenantRef(t, t.tripId, trip, { onDelete: "cascade" }),
		tenantRef(t, t.engineerId, engineer, { onDelete: "cascade" }),
		uniqueIndex("trip_offer_worker").on(t.organizationId, t.tripId, t.engineerId),
		index("trip_offer_engineer").on(t.organizationId, t.engineerId),
	],
);
