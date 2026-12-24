/**
 * The invoices module's contribution to core (see `#lib/server/extensions.ts`): an order that core
 * has saved refreshes the invoice card on its page. What can be billed is in `./billable.ts`, the
 * invoices in `./invoices.ts`.
 */
import { accessRules } from "#lib/access/extensions.ts";
import { committed } from "#lib/orders/extensions.ts";
import { searchSources } from "#lib/search/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { getOrderInvoice } from "../invoices.remote.ts";
import { invoicesAccess } from "./access.ts";
import { invoiceRecords } from "./records.ts";

export default defineServerModule("invoices", [
	contribute(searchSources, () => [
		{ section: "invoices", subject: "invoice", records: invoiceRecords() },
	]),
	contribute(accessRules, () => invoicesAccess),
	contribute(committed, ({ number }) => {
		void getOrderInvoice(number).refresh();
	}),
]);
