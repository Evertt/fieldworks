import { index, integer, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { createdAt, day, moment, tenantRef, tenantTable } from "#lib/server/db/columns.ts";
import { customer, engineer } from "#lib/server/db/schema.ts";

import {
	executions,
	palletConditions,
	palletStatuses,
	scanOutcomes,
	stopKinds,
	tripStatuses,
	zones,
} from "../model.ts";

// These tables reference the core's (customers, engineers), never the other way round.

/** A truck of the own fleet: its plate, model and pallet places. */
export const transportVehicle = tenantTable(
	"transport_vehicle",
	{
		plate: text("plate").notNull(),
		model: text("model").notNull(),
		palletPlaces: integer("pallet_places").notNull(),
	},
	(table) => [uniqueIndex("transport_vehicle_plate").on(table.organizationId, table.plate)],
	{ referenced: true },
);

/**
 * A driver: one of the tenant's engineers (so they sign in to the engineer portal), with the last
 * day their driver's certificate (code 95) is valid, which the planning's rules check.
 */
export const transportDriver = tenantTable(
	"transport_driver",
	{
		engineerId: integer("engineer_id").notNull(),
		certificateUntil: day("certificate_until").notNull(),
	},
	(table) => [
		uniqueIndex("transport_driver_engineer").on(table.organizationId, table.engineerId),
		tenantRef(table, table.engineerId, engineer, { onDelete: "cascade" }),
	],
	{ referenced: true },
);

/**
 * A trip for a customer: its load, its time window, who drives it in what (none while it's not
 * assigned), and its money. Made from an order email (`source` `email`) or by hand.
 */
export const transportTrip = tenantTable(
	"transport_trip",
	{
		/** `R-20418`. */
		number: text("number").notNull(),
		customerId: integer("customer_id").notNull(),
		reference: text("reference"),
		status: text("status", { enum: tripStatuses }).notNull().default("planned"),
		driverId: integer("driver_id"),
		vehicleId: integer("vehicle_id"),
		execution: text("execution", { enum: executions }).notNull().default("own"),
		carrier: text("carrier"),
		pallets: integer("pallets").notNull(),
		condition: text("condition", { enum: palletConditions }).notNull().default("dry"),
		startsAt: moment("starts_at").notNull(),
		endsAt: moment("ends_at").notNull(),
		loadedKm: integer("loaded_km").notNull().default(0),
		emptyKm: integer("empty_km").notNull().default(0),
		fuelLitres: integer("fuel_litres").notNull().default(0),
		revenueCents: integer("revenue_cents").notNull().default(0),
		costCents: integer("cost_cents").notNull().default(0),
		/** Where it came from: `email` (the AI intake) or `manual`. */
		source: text("source").notNull().default("manual"),
		notes: text("notes"),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("transport_trip_number").on(table.organizationId, table.number),
		index("transport_trip_starts").on(table.organizationId, table.startsAt),
		index("transport_trip_customer").on(table.organizationId, table.customerId),
		index("transport_trip_driver").on(table.organizationId, table.driverId),
		index("transport_trip_vehicle").on(table.organizationId, table.vehicleId),
		tenantRef(table, table.customerId, customer, { onDelete: "cascade" }),
		tenantRef(table, table.driverId, transportDriver),
		tenantRef(table, table.vehicleId, transportVehicle),
	],
	{ referenced: true },
);

/** A stop of a trip, in its order: where it loads or unloads how many pallets, and when. */
export const transportStop = tenantTable(
	"transport_stop",
	{
		tripId: integer("trip_id").notNull(),
		position: integer("position").notNull(),
		kind: text("kind", { enum: stopKinds }).notNull(),
		name: text("name").notNull(),
		address: text("address"),
		plannedAt: moment("planned_at").notNull(),
		pallets: integer("pallets").notNull(),
		arrivedAt: moment("arrived_at"),
		/** The proof of delivery: who signed, their signature (a PNG data URL), and when. */
		podName: text("pod_name"),
		podSignature: text("pod_signature"),
		podAt: moment("pod_at"),
	},
	(table) => [
		uniqueIndex("transport_stop_position").on(table.organizationId, table.tripId, table.position),
		tenantRef(table, table.tripId, transportTrip, { onDelete: "cascade" }),
	],
);

/** A storage location in the depot (`A-01-01`), in its zone. */
export const transportLocation = tenantTable(
	"transport_location",
	{
		code: text("code").notNull(),
		zone: text("zone", { enum: zones }).notNull(),
	},
	(table) => [uniqueIndex("transport_location_code").on(table.organizationId, table.code)],
	{ referenced: true },
);

/**
 * A pallet in the depot, by its barcode (SSCC): its customer, what's on it, its status and its one
 * place: a dock (received), a location (stored) or none (announced, picked). A location holds one
 * pallet (`transport_pallet_location`), so a pallet can't be stored where another is.
 */
export const transportPallet = tenantTable(
	"transport_pallet",
	{
		barcode: text("barcode").notNull(),
		customerId: integer("customer_id").notNull(),
		condition: text("condition", { enum: palletConditions }).notNull().default("dry"),
		weightKg: integer("weight_kg").notNull(),
		colli: integer("colli").notNull(),
		status: text("status", { enum: palletStatuses }).notNull().default("announced"),
		dock: text("dock"),
		locationId: integer("location_id"),
		storedAt: moment("stored_at"),
	},
	(table) => [
		uniqueIndex("transport_pallet_barcode").on(table.organizationId, table.barcode),
		// SQLite lets several rows have no location: only stored pallets are held to one each.
		uniqueIndex("transport_pallet_location").on(table.organizationId, table.locationId),
		index("transport_pallet_customer").on(table.organizationId, table.customerId),
		tenantRef(table, table.customerId, customer, { onDelete: "cascade" }),
		tenantRef(table, table.locationId, transportLocation),
	],
);

/** Every scan, also the refused ones: the warehouse's live scan log. */
export const transportScan = tenantTable(
	"transport_scan",
	{
		at: moment("at").notNull(),
		userName: text("user_name").notNull(),
		barcode: text("barcode").notNull(),
		from: text("from"),
		to: text("to"),
		outcome: text("outcome", { enum: scanOutcomes }).notNull(),
		message: text("message"),
	},
	(table) => [index("transport_scan_at").on(table.organizationId, table.at)],
);
