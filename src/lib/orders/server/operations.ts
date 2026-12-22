import { and, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { getTimeZone } from "#lib/dates.ts";
import type { ManualOrderStatus } from "#lib/models.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { order, orderRequest } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { defineOperation, type Operation } from "#lib/server/undo/operation.ts";

import { can, plannedStatus } from "../lifecycle.ts";
import {
	decisionOf,
	type OrderDecision,
	type OrderPlan,
	restoreDecision,
	transitionOrder,
} from "./lifecycle.ts";
import { assignOrder } from "./order-changes.ts";

const undo: Operation<{ id: number }, OrderDecision>["undo"] = (tx, { subject, state }) =>
	restoreDecision(tx, Number(subject.id), state);

const findOrder = async (tx: Transaction, id: number) =>
	orNotFound(
		await tx.query.order.findFirst({ where: idInTenant(order, id) }),
		m.orders_not_found_plain(),
	);

/** A change the customer is told of at once is final when they reported the order. */
async function unlessReported(tx: Transaction, id: number) {
	const reported = await tx.query.orderRequest.findFirst({
		columns: { orderId: true },
		where: and(inTenant(orderRequest), eq(orderRequest.orderId, id)),
	});
	return reported ? "customer_told" : true;
}

/** A manual status change is final when the customer reported the order. */
export const orderStatus = defineOperation<{ id: number; to: ManualOrderStatus }, OrderDecision>({
	name: "orders.status",
	type: "order",
	async apply(tx, { id, to }) {
		const found = await findOrder(tx, id);
		if (found.status === to) return;
		await transitionOrder(tx, { verb: "set", id, to });
		const undoable = await unlessReported(tx, id);
		return { subject: orderSubject(found), state: decisionOf(found), undoable };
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

/** Whether planning `found` as `plan` says leaves it as it is, to the minute (as `time` has it). */
function planned(
	found: typeof order.$inferSelect,
	{ engineerId, day, time }: Omit<OrderPlan, "id">,
) {
	const at = found.scheduledFor?.toZonedDateTimeISO(getTimeZone());
	return (
		can("plan", found.status) &&
		plannedStatus(found.status, engineerId) === found.status &&
		found.engineerId === engineerId &&
		at !== undefined &&
		at.toPlainDate().equals(day) &&
		at.toPlainTime().toString({ smallestUnit: "minute" }) === time
	);
}

/**
 * The planner's move (`OrderPlan`, its day as text). Final when the customer reported the order,
 * unless it left the status and the exact appointment as they were: then nobody is mailed. That's
 * read back, as another engineer can also schedule a quote or take the seconds off the appointment.
 */
export const orderPlan = defineOperation<
	{ id: number; engineerId: number | null; day: string; time: string },
	OrderDecision
>({
	name: "orders.plan",
	type: "order",
	async apply(tx, { id, day, ...to }) {
		const found = await findOrder(tx, id);
		const plan = { ...to, day: Temporal.PlainDate.from(day) };
		if (planned(found, plan)) return;
		await transitionOrder(tx, { verb: "plan", id, ...plan });
		const now = decisionOf(await findOrder(tx, id));
		const state = decisionOf(found);
		const untold = now.status === state.status && now.scheduledFor === state.scheduledFor;
		const undoable = untold || (await unlessReported(tx, id));
		return { subject: orderSubject(found), state, undoable };
	},
	undo,
});
