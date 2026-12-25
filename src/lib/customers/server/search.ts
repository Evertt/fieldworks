/** The customers in the office's search (`#lib/search/`): by what their list finds them by. */
import { sql } from "drizzle-orm";

import type { SearchSource } from "#lib/search/extensions.ts";
import { customer } from "#lib/server/db/schema.ts";
import { customerRecords } from "#lib/server/lists/index.ts";

import { customersList } from "../list/customers-list.ts";

export const customerSearch = (): SearchSource => ({
	section: "customers",
	subject: "customer",
	list: customersList,
	records: {
		...customerRecords(),
		detail: sql`${customer.code} || ' · ' || ${customer.city}`,
		search: [
			customer.name,
			customer.code,
			customer.contactName,
			customer.email,
			customer.phone,
			customer.city,
		],
	},
});
