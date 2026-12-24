import { desc } from "drizzle-orm";

import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { customer } from "#lib/server/db/schema.ts";
import type { RecordSource } from "#lib/server/lists/index.ts";

import { invoice } from "./schema.ts";

/** The invoices with their customer, newest first, for the office's search. */
export const invoiceRecords = (): RecordSource => ({
	from: (fields) =>
		db
			.select(fields)
			.from(invoice)
			.innerJoin(...tenantJoin(customer, invoice.customerId))
			.$dynamic(),
	scope: () => inTenant(invoice),
	value: invoice.number,
	label: invoice.number,
	detail: customer.name,
	search: [invoice.number, customer.name, customer.code],
	sort: [desc(invoice.createdAt), desc(invoice.id)],
});
