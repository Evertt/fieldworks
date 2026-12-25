// An order's status, changed from its badge: in the orders list and on its page.
import * as v from "valibot";

import { manualOrderStatuses, orderStatuses } from "#lib/models.ts";
import { recordId } from "#lib/schema.ts";
import { refreshRequested } from "#lib/server/lists/index.ts";
import { forMembers } from "#lib/server/remote-functions.ts";
import { runOperation } from "#lib/server/undo/run.ts";

import { getOrderFacets, getOrders } from "./list/order-list.remote.ts";
import { getOrder } from "./order.remote.ts";
import { orderStatus } from "./server/operations.ts";

/**
 * Gives one of the tenant's orders a status that can be given by hand, as the order form and the
 * bulk action do (`transitionOrder()`'s `set`: not an invoiced order; the modules' parts follow, and a
 * module may refuse, e.g. for a shortage of stock), unless it no longer has the status the user saw (`from`). A refusal is a 400 with its reason, a 404 if
 * there's no such order; the list's pages, its filters' counts and the order's page that the client asks
 * for are refreshed.
 */
export const setOrderStatus = forMembers.command(
	v.object({
		id: recordId(),
		/** The status the user saw. */
		from: v.optional(v.picklist(orderStatuses)),
		status: v.picklist(manualOrderStatuses),
	}),
	async ({ id, from, status }) => {
		const result = await runOperation(orderStatus, { id, from, to: status });
		await refreshRequested(getOrders, getOrderFacets, getOrder);
		return result;
	},
);
