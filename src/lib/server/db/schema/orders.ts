import {
	foreignKey,
	index,
	integer,
	primaryKey,
	real,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

import {
	orderPriorities,
	orderStatuses,
	orderTypes,
	reportChannels,
	reportFaults,
} from "#lib/models.ts";

import { user } from "../auth.schema.ts";
import {
	createdAt,
	day,
	moment,
	optionalTenantColumns,
	optionalTenantRef,
	tenantRef,
	tenantTable,
} from "../columns.ts";
import { customer, customerSite } from "./customers.ts";
import { depot } from "./depots.ts";
import { engineer } from "./engineers.ts";
import { equipment } from "./equipment.ts";

/** A work order for a customer, usually on one or more of their units (`orderUnit`). */
export const order = tenantTable(
	"order",
	{
		number: text("number").notNull(),
		customerId: integer("customer_id").notNull(),
		/** Unassigned while the order is a quote. */
		engineerId: integer("engineer_id"),
		type: text("type", { enum: orderTypes }).notNull(),
		status: text("status", { enum: orderStatuses }).notNull(),
		priority: text("priority", { enum: orderPriorities }).notNull(),
		description: text("description").notNull(),
		scheduledFor: moment("scheduled_for"),
		scheduledUntil: moment("scheduled_until"),
		customerReference: text("customer_reference"),
		purchaseNumber: text("purchase_number"),
		contactName: text("contact_name"),
		contactPhone: text("contact_phone"),
		contactEmail: text("contact_email"),
		planningRemarks: text("planning_remarks"),
		customerRemarks: text("customer_remarks"),
		externalId: text("external_id"),
		completedAt: moment("completed_at"),
		laborHours: real("labor_hours").notNull().default(0),
		createdAt: createdAt(),
	},
	(table) => [
		// Unique within a tenant; another tenant may use the same number.
		uniqueIndex("order_organization_external_id").on(table.organizationId, table.externalId),
		uniqueIndex("order_organization_number").on(table.organizationId, table.number),
		// For the order's units, which must be its own customer's.
		uniqueIndex("order_customer_id").on(table.customerId, table.id),
		// For the orders list, which is newest first by default and filters by these.
		index("order_organization_created").on(table.organizationId, table.createdAt),
		index("order_organization_status").on(table.organizationId, table.status),
		index("order_organization_customer").on(table.organizationId, table.customerId),
		index("order_organization_engineer").on(table.organizationId, table.engineerId),
		tenantRef(table, table.customerId, customer),
		tenantRef(table, table.engineerId, engineer),
	],
	{ referenced: true },
);

/**
 * One of the units an order is about, e.g. one of the fifteen doors of a yearly inspection. An
 * order has none (a new installation, a survey) or several, in the order they're worked on
 * (`position`, from 0); a unit is on an order at most once. The unit is the order's customer's, so
 * a unit on orders can't move to another customer, and an order keeps no units of a customer it no
 * longer has.
 */
export const orderUnit = tenantTable(
	"order_unit",
	{
		orderId: integer("order_id").notNull(),
		/** The order's customer, whose unit it must be. */
		customerId: integer("customer_id").notNull(),
		equipmentId: integer("equipment_id").notNull(),
		/** Where it comes among the order's units, from 0. */
		position: integer("position").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.orderId, table.equipmentId] }),
		// What the modules' rows about an order's unit refer to, with the tenant (e.g. a checklist).
		uniqueIndex("order_unit_organization_order_equipment").on(
			table.organizationId,
			table.orderId,
			table.equipmentId,
		),
		uniqueIndex("order_unit_order_position").on(table.orderId, table.position),
		// A unit's orders: its service history, its open orders in the equipment list. With the
		// customer (the unit's only one while it's on orders), also the key to the unit.
		index("order_unit_equipment").on(table.equipmentId, table.customerId, table.orderId),
		index("order_unit_customer_order").on(table.customerId, table.orderId),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
		// The order's own customer…
		foreignKey({
			columns: [table.customerId, table.orderId],
			foreignColumns: [order.customerId, order.id],
		}).onDelete("cascade"),
		// …and that customer's unit; a unit with orders can't be deleted.
		foreignKey({
			columns: [table.customerId, table.equipmentId],
			foreignColumns: [equipment.customerId, equipment.id],
		}),
	],
	{ key: "own" },
);

/**
 * An engineer who works on an order besides its own (`order.engineerId`, who leads it): it's in
 * their portal too, and they do there what the lead does. One who becomes the lead stays here,
 * unnoticed.
 */
export const orderColleague = tenantTable(
	"order_colleague",
	{
		orderId: integer("order_id").notNull(),
		engineerId: integer("engineer_id").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.orderId, table.engineerId] }),
		index("order_colleague_organization_order").on(table.organizationId, table.orderId),
		index("order_colleague_engineer").on(table.organizationId, table.engineerId, table.orderId),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
		tenantRef(table, table.engineerId, engineer, { onDelete: "cascade" }),
	],
	{ key: "own" },
);

/**
 * The days of a job of several days that one of its engineers (its own or a colleague) works on it,
 * when that isn't all of them: counted from its first day (0), so they move along with the order.
 */
export const orderWorkerDays = tenantTable(
	"order_worker_days",
	{
		orderId: integer("order_id").notNull(),
		engineerId: integer("engineer_id").notNull(),
		fromDay: integer("from_day").notNull(),
		untilDay: integer("until_day").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.orderId, table.engineerId] }),
		index("order_worker_days_organization_order").on(table.organizationId, table.orderId),
		index("order_worker_days_engineer").on(table.organizationId, table.engineerId),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
		tenantRef(table, table.engineerId, engineer, { onDelete: "cascade" }),
	],
	{ key: "own" },
);

/**
 * What a tenant changed about one of the order types, which managers keep on the settings page
 * (`#lib/orders/types.ts`): its own names, by language, and whether the order form leaves it out.
 * A type without a row is as standard. Loaded with the tenant, once per request (`loadTenant()`).
 */
export const orderTypeSetting = tenantTable(
	"order_type_setting",
	{
		type: text("type", { enum: orderTypes }).notNull(),
		/** By locale (`{ "nl": "Offerte-opname" }`); a language without a name has the standard one. */
		names: text("names", { mode: "json" }).$type<Partial<Record<string, string>>>().notNull(),
		selfPlan: integer("self_plan", { mode: "boolean" }).notNull().default(false),
		hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
	},
	(table) => [primaryKey({ columns: [table.organizationId, table.type] })],
	{ key: "own" },
);

// --- Engineer portal ------------------------------------------------------------------------------
/**
 * The receipt for a phone's create request. Kept even if the order is later deleted:
 * replaying the request must never re-create it. The number is a historical label.
 */
export const orderCreation = tenantTable(
	"order_creation",
	{
		clientKey: text("client_key").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		fingerprint: text("fingerprint").notNull(),
		number: text("number").notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		primaryKey({ columns: [table.organizationId, table.clientKey] }),
		index("order_creation_user").on(table.userId),
	],
	{ key: "own" },
);

/** A historical receipt survives removal of the time entry, so a replay cannot recreate it.
 * The visit and submitted values are fingerprints only. */
export const timeReceipt = tenantTable(
	"time_receipt",
	{
		clientKey: text("client_key").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		visit: text("visit").notNull(),
		fingerprint: text("fingerprint").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.organizationId, table.clientKey] }),
		index("time_receipt_user").on(table.userId),
	],
	{ key: "own" },
);

// What engineers record on their orders in the field (see `src/routes/(mobile)/(engineer)/my`).

/** A note written on an order while working on it. */
export const orderNote = tenantTable(
	"order_note",
	{
		/** Immutable mobile intent. Online forms and older clients leave this empty. */
		clientKey: text("client_key"),
		orderId: integer("order_id").notNull(),
		/** Who wrote it; empty once their account is deleted. */
		userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
		text: text("text").notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("order_note_key").on(table.organizationId, table.clientKey),
		index("order_note_order").on(table.organizationId, table.orderId, table.createdAt),
		index("order_note_user").on(table.userId),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
	],
);

/**
 * Time worked on an order: one visit or day of one engineer, with their travel and any extra work.
 * What they add up to is the order's `laborHours` (`#lib/orders/time/time.ts`), which the price
 * follows. Clock times are the engineer's own, `HH:MM`; durations are whole minutes, distances
 * kilometres.
 */
export const orderTime = tenantTable(
	"order_time",
	{
		orderId: integer("order_id").notNull(),
		/** Who worked; empty for time taken over from elsewhere of someone who's no engineer here. */
		engineerId: integer("engineer_id"),
		/** Their name when it was registered. */
		workerName: text("worker_name").notNull(),
		day: day("day").notNull(),
		workStart: text("work_start"),
		workEnd: text("work_end"),
		breakMinutes: integer("break_minutes").notNull().default(0),
		/** The time on site, without the break. */
		workMinutes: integer("work_minutes").notNull().default(0),
		outboundAllocation: text("outbound_allocation", { enum: ["order", "hours", "review"] }),
		travelToMinutes: integer("travel_to_minutes").notNull().default(0),
		travelBackMinutes: integer("travel_back_minutes").notNull().default(0),
		distanceTo: integer("distance_to").notNull().default(0),
		distanceBack: integer("distance_back").notNull().default(0),
		/** Work besides what was ordered, on top of the time on site. */
		extraMinutes: integer("extra_minutes").notNull().default(0),
		extraDescription: text("extra_description"),
		/** Whether the extra work was unforeseen, rather than agreed on. */
		extraUnforeseen: integer("extra_unforeseen", { mode: "boolean" }).notNull().default(false),
		/** What the office adds to the time, or takes off it. */
		correctionMinutes: integer("correction_minutes").notNull().default(0),
		/** Who corrected it; empty once their account is deleted. */
		correctedBy: text("corrected_by").references(() => user.id, { onDelete: "set null" }),
		createdAt: createdAt(),
	},
	(table) => [
		index("order_time_order").on(table.organizationId, table.orderId, table.day),
		index("order_time_engineer").on(table.organizationId, table.engineerId, table.day),
		index("order_time_corrected_by").on(table.correctedBy),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
		tenantRef(table, table.engineerId, engineer),
	],
	{ referenced: true },
);

/** A declared drive back, even when the engineer selected no business base.
 * No declaration is inferred from the four numeric fields on an older entry. */
export const orderTimeReturn = tenantTable(
	"order_time_return",
	{
		entryId: integer("entry_id").primaryKey(),
		...optionalTenantColumns("depot"),
	},
	(t) => [
		tenantRef(t, t.entryId, orderTime, { onDelete: "cascade" }),
		index("order_time_return_entry").on(t.organizationId, t.entryId),
		...optionalTenantRef(t, "depot", depot),
	],
	{ key: "own" },
);

/** One manually entered leg. The versioned business route key contains no coordinates. */
export const manualDistance = tenantTable(
	"manual_distance",
	{
		entryId: integer("entry_id").notNull(),
		leg: text("leg", { enum: ["outbound", "back"] }).notNull(),
		engineerId: integer("engineer_id").notNull(),
		route: text("route").notNull(),
		day: day("day").notNull(),
		kilometres: integer("kilometres").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.organizationId, table.entryId, table.leg] }),
		index("manual_distance_route").on(
			table.organizationId,
			table.engineerId,
			table.route,
			table.day,
		),
		index("manual_distance_day").on(table.organizationId, table.day),
		tenantRef(table, table.entryId, orderTime, { onDelete: "cascade" }),
		tenantRef(table, table.engineerId, engineer, { onDelete: "cascade" }),
	],
	{ key: "own", fleeting: true },
);

/**
 * The sign-off of a completed order, the work order's signatures: who signed for the customer and
 * their signature as drawn on the engineer's screen (a PNG data URL), and the engineer's own. A
 * job can also be completed without the customer's (nobody was there, say): then `unsignedReason`
 * says why. One per order; completing it again replaces it.
 */
export const orderSignoff = tenantTable(
	"order_signoff",
	{
		orderId: integer("order_id").primaryKey(),
		/** Who signed for the customer, and their signature: both, or neither (`unsignedReason`). */
		signerName: text("signer_name"),
		signature: text("signature"),
		/** Why the customer didn't sign, which they read too; empty when they did. */
		unsignedReason: text("unsigned_reason"),
		/**
		 * The engineer's own signature on the work order, besides the customer's: their name and
		 * drawing. None on the sign-offs from before engineers signed too.
		 */
		engineerName: text("engineer_name"),
		engineerSignature: text("engineer_signature"),
		/** Who collected it; empty once their account is deleted. */
		userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
		signedAt: moment("signed_at").notNull(),
	},
	(table) => [
		index("order_signoff_organization_order").on(table.organizationId, table.orderId),
		index("order_signoff_user").on(table.userId),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
	],
	{ key: "own" },
);

/**
 * An order a customer's contact reported in the customer portal (a breakdown), and the planner's
 * decision on it: while the order is `awaiting_acceptance` there's none; accepting it sets
 * `decidedAt`, rejecting it also `rejectionReason`, which the customer reads in their portal.
 * Orders made in the office have none.
 */
export const orderRequest = tenantTable(
	"order_request",
	{
		orderId: integer("order_id").primaryKey(),
		/** Who reported it; empty once their account is deleted (`reporterName` keeps who it was). */
		userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
		reporterName: text("reporter_name").notNull(),
		/**
		 * The language they reported it in (`en`, `nl`), which the mails about its progress are
		 * written in; none for reports made before it was kept (they get the default language's).
		 */
		reporterLocale: text("reporter_locale"),
		decidedAt: moment("decided_at"),
		/** Who accepted or rejected it; empty once their account is deleted. */
		decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
		/** Why it was rejected, for the customer; none when it was accepted. */
		rejectionReason: text("rejection_reason"),
		/** What kind of fault the customer chose ("Wat is er aan de hand?"); none if they chose none. */
		fault: text("fault", { enum: reportFaults }),
		/**
		 * How they came to report it: from a scanned QR code, or in the portal; none for reports made
		 * before it was kept (shown as the portal's).
		 */
		via: text("via", { enum: reportChannels }),
		/** Office-only evidence as submitted. Labels survive source edits. Files are never copied. */
		followUp: text("follow_up", { mode: "json" }).$type<{
			source?: { id: number; number: string };
			unit?: { id: number; serial: string };
			finding?: { id: number; text: string; remark: string | null };
			photoIds: number[];
			/** A planning estimate only, never payable or billable labour. */
			estimatedMinutes?: number;
			parts: { id: number; sku: string; name: string }[];
		}>(),
	},
	(table) => [
		index("order_request_organization_order").on(table.organizationId, table.orderId),
		index("order_request_user").on(table.userId),
		index("order_request_decided_by").on(table.decidedBy),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
	],
	{ key: "own" },
);

/**
 * A photo of an order, as the customer's contact took it when reporting a breakdown in the portal
 * (shrunk in their browser first). The image is in the photo store (`photoStore()`: an R2 bucket on
 * Cloudflare, else a folder) under `objectKey`, which starts with the tenant's id; this row says
 * whose it is. Customer access follows the photo’s own scope in the access registry. It is served by `/photos/<id>`, never at a public URL. Deleting the order
 * deletes the rows; the files stay in the store.
 */
export const orderPhoto = tenantTable(
	"order_photo",
	{
		orderId: integer("order_id").notNull(),
		/** Where it comes among the order's photos, from 0. */
		position: integer("position").notNull(),
		/** A lost unit link must never turn unit evidence into an order-wide photo. */
		scope: text("scope", { enum: ["order", "unit", "internal"] })
			.notNull()
			.default("order"),
		phase: text("phase", { enum: ["before", "after"] }),
		caption: text("caption"),
		objectKey: text("object_key").notNull(),
		contentType: text("content_type").notNull(),
		/** In bytes. */
		size: integer("size").notNull(),
		/** Who added it; empty once their account is deleted. */
		userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
		createdAt: createdAt(),
	},
	(table) => [
		index("order_photo_organization_order").on(table.organizationId, table.orderId, table.position),
		index("order_photo_user").on(table.userId),
		uniqueIndex("order_photo_order_id").on(table.organizationId, table.orderId, table.id),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
	],
);

/** The photo stays on the order if its unit leaves. Its site at assignment fixes the audience. */
export const orderPhotoUnit = tenantTable(
	"order_photo_unit",
	{
		photoId: integer("photo_id").primaryKey(),
		orderId: integer("order_id").notNull(),
		equipmentId: integer("equipment_id").notNull(),
		siteId: integer("site_id").notNull(),
	},
	(t) => [
		uniqueIndex("order_photo_unit_photo").on(t.organizationId, t.photoId),
		index("order_photo_unit_source").on(t.organizationId, t.orderId, t.photoId),
		index("order_photo_unit_unit").on(t.organizationId, t.orderId, t.equipmentId),
		index("order_photo_unit_site").on(t.organizationId, t.siteId),
		tenantRef(t, [t.orderId, t.photoId], orderPhoto, {
			onDelete: "cascade",
			to: [orderPhoto.orderId, orderPhoto.id],
		}),
		tenantRef(t, [t.orderId, t.equipmentId], orderUnit, {
			onDelete: "cascade",
			to: [orderUnit.orderId, orderUnit.equipmentId],
		}),
		tenantRef(t, t.siteId, customerSite, { onDelete: "cascade" }),
	],
	{ key: "own" },
);

/** The chosen work site, even when there are no units. An order can still cover several sites. */
export const orderSite = tenantTable(
	"order_site",
	{
		orderId: integer("order_id").primaryKey(),
		customerId: integer("customer_id").notNull(),
		siteId: integer("site_id").notNull(),
	},
	(t) => [
		index("order_site_order").on(t.organizationId, t.orderId),
		index("order_site_customer_order").on(t.customerId, t.orderId),
		index("order_site_customer_site").on(t.customerId, t.siteId),
		tenantRef(t, t.orderId, order, { onDelete: "cascade" }),
		foreignKey({
			columns: [t.customerId, t.orderId],
			foreignColumns: [order.customerId, order.id],
		}).onDelete("cascade"),
		foreignKey({
			columns: [t.customerId, t.siteId],
			foreignColumns: [customerSite.customerId, customerSite.id],
		}),
	],
	{ key: "own" },
);

/** Office uploads. Only explicitly shared files follow the order into the customer portal. */
export const orderDocument = tenantTable(
	"order_document",
	{
		orderId: integer("order_id").notNull(),
		title: text("title").notNull(),
		customerVisible: integer("customer_visible", { mode: "boolean" }).notNull().default(false),
		objectKey: text("object_key").notNull(),
		contentType: text("content_type").notNull(),
		size: integer("size").notNull(),
		filename: text("filename").notNull(),
		userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
		createdAt: createdAt(),
	},
	(t) => [
		index("order_document_order").on(t.organizationId, t.orderId),
		index("order_document_user").on(t.userId),
		tenantRef(t, t.orderId, order, { onDelete: "cascade" }),
	],
);

/**
 * What the office paid a supplier for the order, as free text. Never a billable line, nor a purchase
 * order (a module's), whatever the table's name suggests.
 */
export const supplierCost = tenantTable(
	"order_purchase",
	{
		orderId: integer("order_id").notNull(),
		reference: text("reference").notNull(),
		supplier: text("supplier").notNull(),
		amount: integer("amount").notNull(),
		createdAt: createdAt(),
	},
	(t) => [
		index("order_purchase_order").on(t.organizationId, t.orderId),
		tenantRef(t, t.orderId, order, { onDelete: "cascade" }),
	],
);

/** Order conversation, separate from work records and customer correspondence. */
export const orderMessage = tenantTable(
	"order_message",
	{
		orderId: integer("order_id").notNull(),
		author: text("author").notNull(),
		field: integer("field", { mode: "boolean" }).notNull(),
		text: text("text").notNull(),
		createdAt: createdAt(),
	},
	(t) => [
		index("order_message_order").on(t.organizationId, t.orderId),
		tenantRef(t, t.orderId, order, { onDelete: "cascade" }),
	],
);

/** One shared account of the work across visits. Clearing it keeps its revision. */
export const orderWork = tenantTable(
	"order_work",
	{
		orderId: integer("order_id").primaryKey(),
		text: text("text").notNull(),
	},
	(table) => [
		index("order_work_organization_order").on(table.organizationId, table.orderId),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
	],
	{ key: "own" },
);

/** Aggregate counts of draft requests and outcomes. No link to a visit or engineer. */
export const workDraftPilotUsage = tenantTable(
	"work_draft_pilot_usage",
	{
		requests: integer("requests").notNull().default(0),
		metered: integer("metered").notNull().default(0),
		inputTokens: integer("input_tokens").notNull().default(0),
		outputTokens: integer("output_tokens").notNull().default(0),
		offered: integer("offered").notNull().default(0),
		withheld: integer("withheld").notNull().default(0),
		limited: integer("limited").notNull().default(0),
		failed: integer("failed").notNull().default(0),
		discarded: integer("discarded").notNull().default(0),
	},
	undefined,
	{ key: "tenant" },
);

/** Counts at each elapsed second preserve medians without recording individual events. */
export const workDraftPilotEvent = tenantTable(
	"work_draft_pilot_event",
	{
		event: text("event", { enum: ["dismissed", "applied", "saved"] }).notNull(),
		mode: text("mode", { enum: ["manual", "assisted", "edited", "fallback"] }).notNull(),
		seconds: integer("seconds").notNull(),
		total: integer("total").notNull().default(1),
	},
	(t) => [primaryKey({ columns: [t.organizationId, t.event, t.mode, t.seconds] })],
	{ key: "own" },
);
