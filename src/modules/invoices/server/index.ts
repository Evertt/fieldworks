/**
 * The invoices module's contribution to core (see `#lib/server/extensions.ts`): an order that core
 * has saved refreshes the invoice card on its page, and one on a draft keeps its customer. What can be billed is in `./billable.ts`, the
 * invoices in `./invoices.ts`.
 */
import { accessRules } from "#lib/access/extensions.ts";
import { committed, saving } from "#lib/orders/extensions.ts";
import { searchSources } from "#lib/search/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { getOrderInvoice } from "../invoices.remote.ts";
import { invoicesAccess } from "./access.ts";
import { keepsCustomer } from "./order-customer.ts";
import { invoiceSearch } from "./search.ts";

export default defineServerModule("invoices", [
	contribute(searchSources, () => [invoiceSearch()]),
	contribute(accessRules, () => invoicesAccess),
	contribute(saving, keepsCustomer),
	contribute(committed, ({ number }) => {
		void getOrderInvoice(number).refresh();
	}),
]);
