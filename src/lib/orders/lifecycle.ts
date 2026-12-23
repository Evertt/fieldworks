/**
 * An order's lifecycle: which status can follow which, for whom. The server's moves
 * (`#lib/orders/server/lifecycle.ts`) and the pages' buttons go by these same rules.
 */
import { label } from "#lib/i18n/index.ts";
import {
	type CoreActivityAction,
	isAwaitingAcceptance,
	isEditableOrder,
	manualOrderStatuses,
	openOrderStatuses,
	type OrderStatus,
	orderStatuses,
} from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";

/** Why an order can't be changed or deleted (see `isEditableOrder`). */
export const notEditable = (number: string, change: "changed" | "deleted") =>
	change === "changed"
		? m.orders_invoiced_cant_change({ number })
		: m.orders_invoiced_cant_delete({ number });

/**
 * Why an order awaiting acceptance can't be changed: it's accepted or rejected first (see
 * `./server/acceptance.ts`), then changed like any other.
 */
export const acceptFirst = (number: string) => m.orders_accept_first({ number });

/**
 * The status an open order gets when it's planned: a quote that gets an engineer and a date is
 * scheduled (as in the seed data, where quotes have neither); other statuses stay as they are.
 * The planner's moves (`plan`) and the planning board's moves share it.
 */
export const plannedStatus = (status: OrderStatus, engineerId: number | null): OrderStatus =>
	status === "quote" && engineerId !== null ? "scheduled" : status;

/** Why an engineer can't do what they asked with one of their orders in its status. */
export const fieldRefusal = (status: OrderStatus) =>
	status === "scheduled" || status === "on_the_way"
		? m.portal_start_first()
		: m.portal_cant_change({ status: label("orderStatus", status).toLowerCase() });

/** Who moves an order from one status to another. */
export type OrderActor = "office" | "planner" | "acceptance" | "engineer" | "invoicing";

/** A transition: who makes it, from which statuses, and to which. */
export interface TransitionRule {
	by: OrderActor;
	from: readonly OrderStatus[];
	/** The statuses it moves to, or how the status it moves to follows (the planner's). */
	to: readonly OrderStatus[] | ((from: OrderStatus, engineerId: number | null) => OrderStatus);
	/** The action its activity entry is logged with. */
	action: CoreActivityAction;
	/** Why it can't move an order in its status. */
	refusal?: (order: { number: string; status: OrderStatus }) => string;
	/**
	 * The completion date: "follows" the status (kept while done, set when it becomes done,
	 * cleared otherwise; the default), is the move's moment ("at"), or is left "untouched".
	 */
	completedAt?: "follows" | "at" | "untouched";
	/** A move to the status it has: "skip" does nothing (the default); "move" still makes it. */
	same?: "skip" | "move";
}

/**
 * Every way an order's status changes, by its verb. The rows are the only place that says which
 * status may follow which, and for whom: the rules below and the server's moves read them.
 */
export const orderTransitions = {
	/** The office gives it a status by hand (the order form, the list's status, bulk). */
	set: {
		by: "office",
		from: orderStatuses.filter(
			(status) => isEditableOrder(status) && !isAwaitingAcceptance(status),
		),
		to: manualOrderStatuses,
		action: "updated",
		refusal: ({ number, status }) =>
			isAwaitingAcceptance(status) ? acceptFirst(number) : notEditable(number, "changed"),
	},
	/**
	 * The planner gives an open order an engineer (or nobody) and a time: a quote that gets an
	 * engineer is scheduled, others keep their status (`plannedStatus()`).
	 */
	plan: {
		by: "planner",
		from: openOrderStatuses,
		to: plannedStatus,
		action: "scheduled",
		refusal: () => m.orders_only_open_scheduled(),
		completedAt: "untouched",
		same: "move",
	},
	/** A planner accepts a customer's report: it's then a quote (see `./server/acceptance.ts`). */
	accept: {
		by: "acceptance",
		from: ["awaiting_acceptance"],
		to: ["quote"],
		action: "accepted",
		refusal: ({ number }) => m.orders_not_awaiting_acceptance({ number }),
		completedAt: "untouched",
	},
	/** A planner rejects a customer's report, with a reason the customer reads: it's cancelled. */
	reject: {
		by: "acceptance",
		from: ["awaiting_acceptance"],
		to: ["cancelled"],
		action: "rejected",
		refusal: ({ number }) => m.orders_not_awaiting_acceptance({ number }),
		completedAt: "untouched",
	},
	/** Issuing an invoice makes its completed orders invoiced. */
	invoice: {
		by: "invoicing",
		from: ["completed"],
		to: ["invoiced"],
		action: "updated",
	},
	/** Voiding a sent invoice makes its orders that are still invoiced completed again. */
	uninvoice: {
		by: "invoicing",
		from: ["invoiced"],
		to: ["completed"],
		action: "updated",
	},
	/** The engineer sets out for a scheduled job: the customer reads that they're on the way. */
	depart: {
		by: "engineer",
		from: ["scheduled"],
		to: ["on_the_way"],
		action: "departed",
		refusal: ({ status }) => fieldRefusal(status),
		completedAt: "untouched",
	},
	/** The engineer starts a scheduled job, on the way to it or not. */
	start: {
		by: "engineer",
		from: ["scheduled", "on_the_way"],
		to: ["in_progress"],
		action: "work_started",
		refusal: ({ status }) => fieldRefusal(status),
		completedAt: "untouched",
	},
	/** The engineer completes the job under way, with the customer's sign-off. */
	complete: {
		by: "engineer",
		from: ["in_progress"],
		to: ["completed"],
		action: "completed",
		refusal: ({ status }) => fieldRefusal(status),
		completedAt: "at",
	},
} as const satisfies Record<string, TransitionRule>;

/** A way an order's status changes (see `orderTransitions`). */
export type OrderVerb = keyof typeof orderTransitions;

/** Whether `verb` can move an order with `status` (whatever it moves it to). */
export const can = (verb: OrderVerb, status: OrderStatus) =>
	isOneOf<OrderStatus>(orderTransitions[verb].from, status);

/** The page's Edit button and the order form: whether an order can be changed in its status. */
export const mayEditOrder = (status: OrderStatus) => can("set", status);

/**
 * The page's Delete button: whether an order can be deleted in its status. Not once it's invoiced;
 * an order awaiting acceptance can be (it isn't accepted first).
 */
export const mayDeleteOrder = (status: OrderStatus) => isEditableOrder(status);

/**
 * The statuses an order with `status` can be given by hand (its own among them), e.g. from the
 * status in the orders list: any of `manualOrderStatuses`; none once it's invoiced, nor while it
 * awaits acceptance (it's accepted or rejected instead).
 */
export const statusChoices = (status: OrderStatus): readonly OrderStatus[] =>
	can("set", status) ? orderTransitions.set.to : [];

/**
 * What an engineer can do in the field (the engineer portal) with one of their orders, by its
 * status. The portal and the modules that add to its order page (`portal.order`) go by it.
 */
export function fieldActions(status: OrderStatus) {
	return {
		/** Tell the customer they're on the way: a scheduled order is then on the way. */
		depart: can("depart", status),
		/** Start the job: a scheduled order (or one on the way) is then in progress. */
		start: can("start", status),
		/** Log hours and materials, and complete it with the customer's sign-off. */
		work: can("complete", status),
		/** Register time, also once the job is done (the way back), until it's invoiced. */
		time: can("complete", status) || status === "completed",
		/** Write a note, e.g. about access or what they found. */
		note: can("start", status) || can("complete", status),
		/** Add photos, e.g. of the type plate or what they found. */
		photo: can("start", status) || can("complete", status),
	};
}

/** Something an engineer can do with one of their orders (see `fieldActions`). */
export type FieldAction = keyof ReturnType<typeof fieldActions>;
