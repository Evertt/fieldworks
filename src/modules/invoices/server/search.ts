import type { SearchSource } from "#lib/search/extensions.ts";
import { customersRecords } from "#lib/server/lists/index.ts";

import { invoicesList } from "../list/invoices-list.ts";
import { invoice } from "./schema.ts";

/** The invoices in the office's search. */
export const invoiceSearch = (): SearchSource => ({
	section: "invoices",
	subject: "invoice",
	list: invoicesList,
	records: customersRecords(invoice),
});
