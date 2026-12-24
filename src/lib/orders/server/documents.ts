/**
 * An order's documents (`defineDocuments()`), served at `/documents/order/<id>`: the office's and
 * the order's engineers', and the customer's once the office shares one (`customerVisible`, which
 * the access registry's `order_document` narrows them by).
 */
import { orderSubject } from "#lib/activity/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { order, orderDocument } from "#lib/server/db/schema.ts";
import { defineDocuments } from "#lib/server/files/documents.ts";
import { orderDocumentPrefix } from "#lib/server/files/keys.ts";
import { orNotFound } from "#lib/server/records.ts";

export const orderDocuments = defineDocuments({
	type: "order_document",
	table: orderDocument,
	prefix: orderDocumentPrefix,
	parent: {
		type: "order",
		key: "orderId",
		find: async (tx, id) => {
			const found = await tx
				.select({ id: order.id, number: order.number })
				.from(order)
				.where(idInTenant(order, id));
			return orderSubject(orNotFound(found, m.orders_not_found_plain()));
		},
	},
	fields: ["customerVisible"],
});
