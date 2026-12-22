import { and, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import type { ManualOrderStatus } from "#lib/models.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { order, orderRequest } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { defineOperation, type Operation } from "#lib/server/undo/operation.ts";

import { decisionOf, type OrderDecision, restoreDecision, transitionOrder } from "./lifecycle.ts";
import { assignOrder } from "./order-changes.ts";

const undo: Operation<{ id: number }, OrderDecision>["undo"] = (tx, { subject, state }) =>
	restoreDecision(tx, Number(subject.id), state);

/** A manual status change is final when the customer reported the order. */
export const orderStatus = defineOperation<{ id: number; to: ManualOrderStatus }, OrderDecision>({
	name: "orders.status",
	type: "order",
	async apply(tx, { id, to }) {
		const found = orNotFound(
			await tx.query.order.findFirst({ where: idInTenant(order, id) }),
			m.orders_not_found_plain(),
		);
		if (found.status === to) return;
		await transitionOrder(tx, { verb: "set", id, to });
		const reported = await tx.query.orderRequest.findFirst({
			columns: { orderId: true },
			where: and(inTenant(orderRequest), eq(orderRequest.orderId, id)),
		});
		return {
			subject: orderSubject(found),
			state: decisionOf(found),
			undoable: reported ? "customer_told" : true,
		};
	},
	undo,
});

/** Assigning or clearing the engineer can be undone even on a reported order. */
export const orderAssign = defineOperation<
	{ id: number; engineerId: number | null },
	OrderDecision
>({
	name: "orders.assign",
	type: "order",
	async apply(tx, { id, engineerId }) {
		const found = await assignOrder(tx, id, engineerId);
		if (!found) return;
		return { subject: orderSubject(found), state: decisionOf(found), undoable: true };
	},
	undo,
});
