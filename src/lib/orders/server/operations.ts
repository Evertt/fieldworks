import { and, eq } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { getTimeZone } from "#lib/dates.ts";
import { label } from "#lib/i18n/index.ts";
import type { ManualOrderStatus, OrderStatus } from "#lib/models.ts";
import { refuseIfChanged } from "#lib/server/activity/version.ts";
import { idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { refuseIfReferenced } from "#lib/server/db/errors.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { order, orderRequest } from "#lib/server/db/schema.ts";
import { orNotFound, type Remove } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { defineOperation, type Operation } from "#lib/server/undo/operation.ts";
import { restoreRows } from "#lib/server/undo/rows.ts";
import { runOperation } from "#lib/server/undo/run.ts";

import { appointment, jobSpan, movedWindow, type Planned } from "../appointment.ts";
import { can, plannedStatus } from "../lifecycle.ts";
import { refusedWhole, saveOrderParts } from "./hooks.ts";
import {
	decisionOf,
	type OrderDecision,
	type OrderPlan,
	restoreDecision,
	transitionOrder,
} from "./lifecycle.ts";
import { assignOrder, dropOrder } from "./order-changes.ts";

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

/**
 * A manual status change is final when the customer reported the order. With `from`, the status the
 * user saw, it's refused if the order has moved on since (its engineer completed it).
 */
export const orderStatus = defineOperation<
	{ id: number; from?: OrderStatus; to: ManualOrderStatus },
	OrderDecision
>({
	name: "orders.status",
	type: "order",
	async apply(tx, { id, from, to }) {
		const found = await findOrder(tx, id);
		if (found.status === to) return;
		await transitionOrder(tx, { verb: "set", id, to });
		// After the change, which rolls back: why the order can't have the status at all says more.
		if (from && from !== found.status)
			throw new Refused(
				m.orders_status_moved_on({ status: label("orderStatus", found.status).toLowerCase() }),
			);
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
	{ engineerId, day, time, until }: Omit<OrderPlan, "id">,
) {
	const to = movedWindow(found, appointment(day, time), until);
	const minute = (at: Temporal.Instant | null) =>
		at?.round({ smallestUnit: "minute", roundingMode: "floor" }).toString();
	const last = ({ scheduledFor: at, scheduledUntil }: Planned) =>
		at && jobSpan(at, scheduledUntil).until.toString();
	return (
		can("plan", found.status) &&
		plannedStatus(found.status, engineerId) === found.status &&
		found.engineerId === engineerId &&
		minute(found.scheduledFor) === minute(to.scheduledFor) &&
		last(found) === last(to)
	);
}

/**
 * The planner's move (`OrderPlan`, its day as text). Final when the customer reported the order,
 * unless it left the status and the exact appointment as they were: then nobody is mailed. That's
 * read back, as another engineer can also schedule a quote or take the seconds off the appointment.
 */
export const orderPlan = defineOperation<
	{
		id: number;
		engineerId: number | null;
		day: string;
		time: string;
		until?: string | null;
		version?: number;
	},
	OrderDecision
>({
	name: "orders.plan",
	type: "order",
	async apply(tx, { id, day, until, version, ...to }) {
		const found = await findOrder(tx, id);
		if (version !== undefined) await refuseIfChanged(tx, { type: "order", id }, version);
		const plan = {
			...to,
			day: Temporal.PlainDate.from(day),
			until: until == null ? until : Temporal.PlainDate.from(until),
		};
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

export const orderDelete = defineOperation<{ id: number }, Record<string, never>>({
	name: "orders.delete",
	type: "order",
	async apply(tx, { id }) {
		return { ...(await dropOrder(tx, id)), state: {}, undoable: true };
	},
	async undo(tx, { subject, rows }) {
		const restored = await restoreRows(tx, rows);
		const found = orNotFound(
			await tx.query.order.findFirst({
				columns: { id: true, number: true, status: true },
				where: idInTenant(order, Number(subject.id)),
			}),
			m.orders_not_found_plain(),
		);
		// The modules let go of it before its rows were copied: they take up what its status asks for
		// again, e.g. its stock.
		await saveOrderParts({ tx, order: found, kind: "restore", status: found.status }).catch(
			refusedWhole,
		);
		return restored;
	},
});

/**
 * Deletes one of the current tenant's orders, which can be undone (`orderDelete`). Refuses what
 * `dropOrder()` does, and one that an optional module's record (e.g. an invoice) still refers to.
 * The order's page and the list's bulk delete share it.
 */
export const removeOrder: Remove = (id, options) =>
	refuseIfReferenced(
		() => runOperation(orderDelete, { id }, options),
		m.orders_delete_referenced(),
	);
