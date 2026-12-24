import { desc } from "drizzle-orm";

import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { customer } from "#lib/server/db/schema.ts";
import type { RecordSource } from "#lib/server/lists/index.ts";

import { contract } from "./schema.ts";

/** The contracts with their customer, newest first, for the office's search. */
export const contractRecords = (): RecordSource => ({
	from: (fields) =>
		db
			.select(fields)
			.from(contract)
			.innerJoin(...tenantJoin(customer, contract.customerId))
			.$dynamic(),
	scope: () => inTenant(contract),
	value: contract.number,
	label: contract.number,
	detail: customer.name,
	search: [contract.number, customer.name, customer.code],
	sort: [desc(contract.createdAt), desc(contract.id)],
});
