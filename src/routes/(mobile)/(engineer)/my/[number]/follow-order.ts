import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { toast } from "svelte-sonner";

import { ACCESS_REVOKED } from "#lib/activity/index.ts";
import {
	onAnyChange,
	onRecordChange,
	refreshOnRecordChange,
} from "#lib/components/activity/change-feed.svelte.ts";

/**
 * Keeps a page about one of the engineer's orders up to date: `refresh` runs when the order changes,
 * or one of the records it shows besides (`others`, as `type/id`). When the order is taken off the
 * engineer the page says so and leaves for their list, since it can read nothing more of it; nothing
 * refreshes then (it would be a 404 before the notice). Call it while the page initializes.
 */
export function followOrder(
	order: () => { id: number; number: string },
	refresh: () => void,
	others: () => readonly string[] = () => [],
) {
	let revoked = false;
	refreshOnRecordChange(() => ({ type: "order", id: order().id }), refresh);
	onAnyChange((change) => {
		// After a reconnection (`null`) one of them may have changed.
		if (!revoked && (!change || others().includes(`${change.type}/${change.id}`))) refresh();
	});
	onRecordChange(
		() => ({ type: "order", id: order().id }),
		(change) => {
			if (change?.action !== ACCESS_REVOKED) return;
			revoked = true;
			toast.info(m.portal_order_access_revoked({ number: order().number }));
			void goto(resolve("/(mobile)/(engineer)/my"));
		},
	);
}
