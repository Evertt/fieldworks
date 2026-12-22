import * as v from "valibot";

import { getSubjectActivity } from "#lib/components/activity/activity.remote.ts";
import { getEquipment, getEquipmentFacets, getEquipmentList } from "#lib/equipment/remotes.ts";
import { getOrder, getOrderFacets, getOrders } from "#lib/orders/remotes.ts";
import { orderCommitted } from "#lib/orders/server/index.ts";
import { mayRead } from "#lib/server/access/index.ts";
import { linkTo, type SubjectLink } from "#lib/server/activity/index.ts";
import { refreshRequested } from "#lib/server/lists/index.ts";
import { forMembers } from "#lib/server/remote-functions.ts";
import { operations } from "#lib/server/undo/operations.ts";
import { openOffers } from "#lib/server/undo/run.ts";
import { undoToken } from "#lib/server/undo/undo.ts";

/**
 * Undoes the current user's change of `token` (what its command answered), within the window: a
 * 400 with the reason when it can't (too late, undone already, changed since, not theirs). Answers
 * what it did, as a bulk action does (the records it skipped, with the reason), and refreshes the
 * requested lists. For a single record, refresh its page and history too. When it brought back one
 * deleted record that the user may open, it answers the `link` to it.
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
		const link = await linkToRestored(result.undone);
		return { ...result, ...(link && { link }) };
	},
);

/** The link to the one record that was brought back, if that's what the undo did. */
async function linkToRestored(
	undone: Awaited<ReturnType<typeof undoToken>>["undone"],
): Promise<SubjectLink | undefined> {
	const [one] = undone;
	if (undone.length !== 1 || !one.restored || !(await mayRead(one))) return;
	const { type, id, label } = one;
	const link = await linkTo({ type, id: String(id), label });
	return link.target ? link : undefined;
}

/**
 * The user's changes that can still be undone, newest first, for the shell to offer again after a
 * reload, and the server's clock (`now`, epoch ms), which their windows go by.
 */
export const getOpenOffers = forMembers.query(async () => ({
	offers: await openOffers(),
	now: Date.now(),
}));
