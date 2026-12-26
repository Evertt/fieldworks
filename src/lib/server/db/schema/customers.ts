import { isNull } from "drizzle-orm";
import { index, integer, real, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { contactChannels, customerSegments, sitePriorities, weekdays } from "#lib/models.ts";

import { createdAt, tenantRef, tenantTable } from "../columns.ts";

/** A company that owns equipment and places orders. */
export const customer = tenantTable(
	"customer",
	{
		code: text("code").notNull(),
		name: text("name").notNull(),
		contactName: text("contact_name").notNull(),
		email: text("email").notNull(),
		phone: text("phone").notNull(),
		city: text("city").notNull(),
		country: text("country").notNull(),
		mobile: text("mobile"),
		remarks: text("remarks"),
		externalId: text("external_id"),
		// These three are for information only: no price, VAT or planning reads them.
		maintenanceContract: text("maintenance_contract"),
		standardMinutes: integer("standard_minutes"),
		productsWithoutTax: integer("products_without_tax", { mode: "boolean" })
			.notNull()
			.default(false),
		segment: text("segment", { enum: customerSegments }).notNull(),
		createdAt: createdAt(),
	},
	(table) => [
		// Unique within a tenant; another tenant may use the same code.
		uniqueIndex("customer_organization_code").on(table.organizationId, table.code),
		// The lists' filters search and sort customers by name.
		index("customer_organization_name").on(table.organizationId, table.name),
	],
	{ referenced: true },
);

/**
 * One of a customer's sites (`vestiging`), e.g. their warehouse in Ede: where their equipment is
 * and the engineers go. How the site likes to be contacted and visited, and how to get in, are the
 * site's, not the customer's. A customer has at least one.
 */
export const customerSite = tenantTable(
	"customer_site",
	{
		customerId: integer("customer_id").notNull(),
		/** E.g. "Ede" or "Hoofdvestiging". */
		name: text("name").notNull(),
		/** Street and number; empty for the sites made from a customer's city alone. */
		address: text("address").notNull().default(""),
		postalCode: text("postal_code").notNull().default(""),
		city: text("city").notNull(),
		country: text("country").notNull(),
		/** Where it is on a map, in degrees: both or neither. Of this address: a new one clears them. */
		latitude: real("latitude"),
		longitude: real("longitude"),
		/** Who to ask for on site, if not the customer's contact. */
		contactName: text("contact_name"),
		contactPhone: text("contact_phone"),
		contactEmail: text("contact_email"),
		contactChannel: text("contact_channel", { enum: contactChannels }),
		preferredDay: text("preferred_day", { enum: weekdays }),
		/** When visits suit the site, as times of day (`07:00`, `15:00`): both or neither. */
		slotStart: text("slot_start"),
		slotEnd: text("slot_end"),
		priority: text("priority", { enum: sitePriorities }).notNull().default("normal"),
		/** How to get in and what to mind, e.g. "Melden bij receptie expeditie noord." */
		accessNotes: text("access_notes"),
		createdAt: createdAt(),
	},
	(table) => [
		// For equipment, which must be at a site of its own customer.
		uniqueIndex("customer_site_customer_id").on(table.customerId, table.id),
		index("customer_site_organization_customer").on(table.organizationId, table.customerId),
		tenantRef(table, table.customerId, customer, { onDelete: "cascade" }),
	],
	{ referenced: true },
);

/** A yearly spending limit. No customer means the entire tenant, including its own branches.
 * Extra maintenance is a forecast only and never creates billable contract months. */
export const annualBudget = tenantTable(
	"annual_budget",
	{
		customerId: integer("customer_id"),
		year: integer("year").notNull(),
		amount: integer("amount"),
		maintenance: integer("maintenance").notNull().default(0),
	},
	(t) => [
		tenantRef(t, t.customerId, customer, { onDelete: "cascade" }),
		uniqueIndex("annual_budget_customer_year").on(t.organizationId, t.customerId, t.year),
		uniqueIndex("annual_budget_year").on(t.organizationId, t.year).where(isNull(t.customerId)),
	],
);
