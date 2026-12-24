import { index, integer, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import {
	createdAt,
	day,
	moment,
	optionalTenantColumns,
	optionalTenantRef,
	tenantRef,
	tenantTable,
} from "#lib/server/db/columns.ts";
import { customer, order } from "#lib/server/db/schema.ts";

import { type Line, states } from "../model.ts";

/** One row per version. A customer's decision always names that version's id. */
export const quotation = tenantTable(
	"quotation",
	{
		number: text("number").notNull(),
		version: integer("version").notNull(),
		customerId: integer("customer_id").notNull(),
		recipient: text("recipient").notNull(),
		title: text("title").notNull(),
		expires: day("expires").notNull(),
		state: text("state", { enum: states }).notNull(),
		lines: text("lines", { mode: "json" }).$type<Line[]>().notNull(),
		discount: integer("discount").notNull(),
		selected: text("selected", { mode: "json" }).$type<number[]>().notNull(),
		signer: text("signer"),
		signature: text("signature"),
		decidedAt: moment("decided_at"),
		createdAt: createdAt(),
		...optionalTenantColumns("order"),
	},
	(t) => [
		uniqueIndex("quotation_number_version").on(t.organizationId, t.number, t.version),
		index("quotation_customer").on(t.organizationId, t.customerId),
		tenantRef(t, t.customerId, customer),
		...optionalTenantRef(t, "order", order),
	],
);
