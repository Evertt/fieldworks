/** An order on a draft invoice stays its customer's, so nobody is billed for another's work. */
import { and, eq, ne } from "drizzle-orm";

import type { OrderMutation } from "#lib/orders/extensions.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { order } from "#lib/server/db/schema.ts";
import type { Problem } from "#lib/server/refused.ts";

import { invoice, invoiceLine } from "./schema.ts";

/**
 * Refuses the order form's change of customer while the order is on a draft of its customer until
 * now. (An order on an issued invoice can't be changed at all.) Moving it back to the draft's
 * customer is fine.
 */
export async function keepsCustomer(change: OrderMutation): Promise<Problem[] | undefined> {
	if (change.kind !== "edit") return;
	const [billed] = await change.tx
		.select({ number: invoice.number })
		.from(invoiceLine)
		.innerJoin(...tenantJoin(invoice, invoiceLine.invoiceId))
		.innerJoin(...tenantJoin(order, invoiceLine.orderId))
		.where(
			and(
				inTenant(invoiceLine),
				eq(invoiceLine.orderId, change.order.id),
				eq(invoice.status, "draft"),
				eq(invoice.customerId, change.before.customerId),
				// As stored by now, with the form's customer.
				ne(order.customerId, invoice.customerId),
			),
		)
		.limit(1);
	if (!billed) return;
	return [
		{ path: ["customerId"], message: m.invoices_order_keeps_customer({ number: billed.number }) },
	];
}
