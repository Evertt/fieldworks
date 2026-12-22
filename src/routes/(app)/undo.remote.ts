import * as v from "valibot";

import { getSubjectActivity } from "#lib/components/activity/activity.remote.ts";
import { getEquipment, getEquipmentFacets, getEquipmentList } from "#lib/equipment/remotes.ts";
import { getOrder, getOrderFacets, getOrders } from "#lib/orders/remotes.ts";
import { orderCommitted } from "#lib/orders/server/index.ts";
import { refreshRequested } from "#lib/server/lists/index.ts";
import { forMembers } from "#lib/server/remote-functions.ts";
import { operations } from "#lib/server/undo/operations.ts";
import { openOffers } from "#lib/server/undo/run.ts";
import { undoToken } from "#lib/server/undo/undo.ts";

/**
 * Undoes the current user's change of `token` (what its command answered), within the window: a
 * 400 with the reason when it can't (too late, undone already, changed since, not theirs). Answers
 * what it did, as a bulk action does (the records it skipped, with the reason), and refreshes the
 * requested lists. For a single record, refresh its page and history too.
 */
export const undo = forMembers.command(
	v.object({ token: v.pipe(v.string(), v.maxLength(64)) }),
	async ({ token }) => {
		const result = await undoToken(token, operations());
		if (result.done === 1 && !result.skipped.length && !result.missing) {
			const [{ type, id, label }] = result.undone;
			void getSubjectActivity({ type, id: String(id) }).refresh();
			if (type === "order") {
				void getOrder(label).refresh();
				orderCommitted({ number: label });
			}
			if (type === "equipment") void getEquipment(label).refresh();
		}
		await refreshRequested(getOrders, getOrderFacets, getEquipmentList, getEquipmentFacets);
		return result;
	},
);

/**
 * The user's changes that can still be undone, newest first, for the shell to offer again after a
 * reload, and the server's clock (`now`, epoch ms), which their windows go by.
 */
export const getOpenOffers = forMembers.query(async () => ({
	offers: await openOffers(),
	now: Date.now(),
}));
