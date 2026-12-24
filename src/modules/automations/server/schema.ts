/** The automations module's tables; what they mean is in `../model.ts`. */
import { index, integer, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { type OrderPriority, orderStatuses, type OrderType } from "#lib/models.ts";
import { createdAt, tenantRef, tenantTable } from "#lib/server/db/columns.ts";
import { customer, order, user } from "#lib/server/db/schema.ts";

import { dateFields, runStates, statusTones, triggers } from "../model.ts";

const flag = (name: string) => integer(name, { mode: "boolean" }).notNull();

/** One of the tenant's own statuses, in the tenant's order of them. */
export const progressStatus = tenantTable(
	"progress_status",
	{
		name: text("name").notNull(),
		tone: text("tone", { enum: statusTones }).notNull(),
		position: integer("position").notNull(),
		/** Whether it can be given now. */
		active: flag("active").default(true),
		/** Whether engineers may give it in their app. */
		engineers: flag("engineers"),
		/** Whether customers see it on their orders. */
		customers: flag("customers"),
	},
	(table) => [index("progress_status_position").on(table.organizationId, table.position)],
	{ referenced: true },
);

/** A status an order got: its history, the last one being how it stands. */
export const orderProgress = tenantTable(
	"order_progress",
	{
		orderId: integer("order_id").notNull(),
		statusId: integer("status_id").notNull(),
		note: text("note"),
		/** Who gave it; empty once their account is deleted, or when an automation did. */
		userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
		/** Their name then; empty for an automation. */
		userName: text("user_name").notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		index("order_progress_order").on(table.organizationId, table.orderId),
		index("order_progress_status").on(table.organizationId, table.statusId),
		index("order_progress_user").on(table.userId),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
		tenantRef(table, table.statusId, progressStatus),
	],
);

/** What happens by itself, and when. */
export const automation = tenantTable(
	"automation",
	{
		name: text("name").notNull(),
		enabled: flag("enabled"),
		revision: integer("revision").notNull().default(1),
		trigger: text("trigger", { enum: triggers }).notNull(),
		/** The lifecycle status that sets it off (`order`). */
		orderStatus: text("order_status", { enum: orderStatuses }),
		/** The own status that sets it off (`status`). */
		statusId: integer("status_id"),
		/** The date it counts from (`date`), and how many days after it (before it if negative). */
		dateField: text("date_field", { enum: dateFields }),
		days: integer("days").notNull().default(0),
		/** Alternatives within each set. An empty set allows every value. */
		onlyTypes: text("only_types", { mode: "json" }).$type<OrderType[]>().notNull().default([]),
		onlyPriorities: text("only_priorities", { mode: "json" })
			.$type<OrderPriority[]>()
			.notNull()
			.default([]),
		/** Deleting the last selected customer must never widen a rule to everyone. */
		limitCustomers: flag("limit_customers").default(false),
		/** Who gets its mail; no mail without anyone. */
		toCustomer: flag("to_customer"),
		toReporter: flag("to_reporter"),
		toEngineers: flag("to_engineers"),
		address: text("address"),
		subject: text("subject"),
		body: text("body"),
		/** The own status it gives the order. */
		setStatusId: integer("set_status_id"),
		/** Whether the office's bell rings. */
		alert: flag("alert"),
		createdAt: createdAt(),
	},
	(table) => [
		index("automation_status").on(table.organizationId, table.statusId),
		index("automation_set_status").on(table.organizationId, table.setStatusId),
		tenantRef(table, table.statusId, progressStatus),
		tenantRef(table, table.setStatusId, progressStatus),
	],
	{ referenced: true },
);

export const automationCustomer = tenantTable(
	"automation_customer",
	{
		automationId: integer("automation_id").notNull(),
		customerId: integer("customer_id").notNull(),
	},
	(t) => [
		uniqueIndex("automation_customer_pair").on(t.organizationId, t.automationId, t.customerId),
		index("automation_customer_customer").on(t.organizationId, t.customerId),
		tenantRef(t, t.automationId, automation, { onDelete: "cascade" }),
		tenantRef(t, t.customerId, customer, { onDelete: "cascade" }),
	],
);

/**
 * An automation set off for an order: queued in the transaction that did, carried out once that
 * committed. `key` tells its occasions apart, so a day's automation runs once per order.
 */
export const automationRun = tenantTable(
	"automation_run",
	{
		automationId: integer("automation_id").notNull(),
		orderId: integer("order_id").notNull(),
		key: text("key").notNull(),
		/** Historical match, never a lookup. Missing for runs queued before snapshots. */
		snapshot: text("snapshot", { mode: "json" }).$type<{ revision: number; customerId: number }>(),
		/** The note of the own status that set it off, for its mail. */
		note: text("note"),
		state: text("state", { enum: runStates }).notNull(),
		/** What went wrong. */
		problem: text("problem"),
		createdAt: createdAt(),
	},
	(table) => [
		uniqueIndex("automation_run_key").on(
			table.organizationId,
			table.automationId,
			table.orderId,
			table.key,
		),
		index("automation_run_order").on(table.organizationId, table.orderId),
		index("automation_run_state").on(table.organizationId, table.state),
		tenantRef(table, table.automationId, automation, { onDelete: "cascade" }),
		tenantRef(table, table.orderId, order, { onDelete: "cascade" }),
	],
);
