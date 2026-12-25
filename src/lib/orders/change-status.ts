/**
 * Giving an order a status by hand from its badge, in the orders list and on its page: asks the
 * server, says so in a toast with an Undo, or why it couldn't.
 */
import type { RemoteQueryUpdate } from "$app/server";

import { ran } from "#lib/components/form/submitted.ts";
import { toastChange } from "#lib/components/undo/undo-toast.ts";
import type { OrderStatus } from "#lib/models.ts";
import { m } from "#lib/paraglide/messages.js";

import { orderStatusDisplay } from "./display.ts";
import { setOrderStatus } from "./order-status.remote.ts";

export async function changeOrderStatus(
	{ id, number, status: from }: { id: number; number: string; status: OrderStatus },
	to: OrderStatus,
	{
		updates,
		undone,
	}: {
		/** The queries that show it, asked again with the change. */
		updates: RemoteQueryUpdate[];
		/** Those that an Undo asks again. */
		undone: () => RemoteQueryUpdate[];
	},
) {
	// `statusChoices()` offers only these; the server checks again.
	if (to === "invoiced" || to === "awaiting_acceptance") return;
	const sentAt = Date.now();
	let answer: Awaited<ReturnType<typeof setOrderStatus>> | undefined;
	await ran(async () => {
		answer = await setOrderStatus({ id, from, status: to }).updates(...updates);
	}, m.orders_status_change_failed({ number }));
	if (!answer?.changed) return;
	toastChange(
		m.orders_status_changed({ number, status: orderStatusDisplay[to].label.toLowerCase() }),
		answer.undo,
		{
			sentAt,
			final: answer.final ? [{ label: number, reason: answer.final }] : undefined,
			updates: undone,
		},
	);
}
