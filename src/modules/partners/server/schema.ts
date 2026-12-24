import { index, integer, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { tenantTable, tenantRef } from "#lib/server/db/columns.ts";
import { customer, customerSite, order } from "#lib/server/db/schema.ts";

import { partnerships, type Brief, type Progress, type Result } from "../model.ts";

/** Each side owns a row. A new request gets a new key, even between former partners. */
export const partnership = tenantTable(
	"partnership",
	{
		peer: text("peer").notNull(),
		name: text("name").notNull(),
		key: text("key").notNull(),
		state: text("state", { enum: partnerships }).notNull(),
	},
	(t) => [
		uniqueIndex("partnership_key").on(t.organizationId, t.key),
		index("partnership_peer").on(t.organizationId, t.peer),
	],
	{ referenced: true },
);

export const partnerShare = tenantTable(
	"partner_share",
	{
		partnerId: integer("partner_id").notNull(),
		orderId: integer("order_id").notNull(),
		incoming: integer("incoming", { mode: "boolean" }).notNull(),
		key: text("key").notNull(),
		path: text("path", { mode: "json" }).$type<string[]>().notNull(),
		number: text("number").notNull(),
		message: text("message"),
		status: text("status").$type<Progress>().notNull(),
		day: text("day"),
		reason: text("reason"),
		brief: text("brief", { mode: "json" }).$type<Brief>().notNull(),
		conflicts: text("conflicts", { mode: "json" }).$type<(keyof Brief)[]>().notNull(),
		note: text("note"),
		selectedPhotos: text("selected_photos", { mode: "json" }).$type<number[]>(),
		result: text("result", { mode: "json" }).$type<Result>(),
	},
	(t) => [
		tenantRef(t, t.orderId, order),
		tenantRef(t, t.partnerId, partnership),
		index("partner_share_order").on(t.organizationId, t.orderId),
		index("partner_share_partner").on(t.organizationId, t.partnerId),
		uniqueIndex("partner_share_key").on(t.organizationId, t.key),
	],
);

/** Source ids are opaque names within a peer's namespace. Only local ids are foreign keys. */
export const partnerCustomer = tenantTable(
	"partner_customer",
	{
		peer: text("peer").notNull(),
		source: integer("source").notNull(),
		customerId: integer("customer_id").notNull(),
	},
	(t) => [
		tenantRef(t, t.customerId, customer, { onDelete: "cascade" }),
		index("partner_customer_local").on(t.organizationId, t.customerId),
		uniqueIndex("partner_customer_source").on(t.organizationId, t.peer, t.source),
	],
);
export const partnerSite = tenantTable(
	"partner_site",
	{
		peer: text("peer").notNull(),
		source: text("source").notNull(),
		siteId: integer("site_id").notNull(),
	},
	(t) => [
		tenantRef(t, t.siteId, customerSite, { onDelete: "cascade" }),
		index("partner_site_local").on(t.organizationId, t.siteId),
		uniqueIndex("partner_site_source").on(t.organizationId, t.peer, t.source),
	],
);
