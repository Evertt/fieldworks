import { index, integer, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { member } from "../auth.schema.ts";
import { tenantRef, tenantTable } from "../columns.ts";
import { customer } from "./customers.ts";

/** The office membership that looks after this customer. Leaving clears the assignment,
 * even when the same user later joins the organization again. */
export const customerManager = tenantTable(
	"customer_manager",
	{
		customerId: integer("customer_id").notNull(),
		memberId: text("member_id").notNull(),
	},
	(t) => [
		tenantRef(t, t.customerId, customer, { onDelete: "cascade" }),
		tenantRef(t, t.memberId, member, { onDelete: "cascade" }),
		uniqueIndex("customer_manager_customer").on(t.organizationId, t.customerId),
		index("customer_manager_member").on(t.organizationId, t.memberId),
	],
);
