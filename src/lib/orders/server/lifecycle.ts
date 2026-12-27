/**
 * Moving one of the tenant's orders from one status to another, by a verb of the transition table
 * (`orderTransitions` in `../lifecycle.ts`): the check, the change, the modules' parts and the
 * activity entry, always in the caller's transaction.
 */
import { error } from "@sveltejs/kit";
import { and, eq, isNull } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { isDoneOrder, type ManualOrderStatus, type OrderStatus } from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { refuseIfChanged } from "#lib/server/activity/version.ts";
import {
	currentEngineer,
	currentTenant,
	engineerOrder,
	engineerOrderNotFound,
	idInTenant,
	idsInTenant,
	isSystemUser,
	inTenant,
} from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { order, orderRequest, orderSignoff } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { appointment } from "../appointment.ts";
import type { OrderFormParts } from "../extensions.ts";
import { can, orderTransitions, type TransitionRule } from "../lifecycle.ts";
import { refuseApprovedChange, refusePendingInvoice } from "./approval.ts";
import { moveWindow } from "./creation.ts";
import { refusedWhole, saveOrderParts } from "./hooks.ts";
import { assigneeProblem } from "./order-changes.ts";
import { customerUpdate, type OrderMove, tellReporter } from "./reporter-mail.ts";

/** A move of an order, by its verb, with what that verb needs. */
export type OrderTransition =
	| { verb: "set"; id: number; to: ManualOrderStatus }
	| ({ verb: "plan" } & OrderPlan)
	| { verb: "accept"; id: number; plan?: Omit<OrderPlan, "id"> }
	| { verb: "reject"; id: number; reason: string }
	| { verb: "depart"; id: number }
	| { verb: "start"; id: number }
	| {
			verb: "complete";
			id: number;
			signoff: SignedWork;
	  }
	| InvoicingTransition;

/**
 * The work order's sign-off: the customer's name and signature, or why they didn't sign, and the
 * engineer's signature.
 */
export type SignedWork = { engineerSignature: string } & (
	| { signerName: string; signature: string; unsignedReason?: null }
	| { signerName: null; signature: null; unsignedReason: string }
);

/** A move of one order (all but invoicing's). */
type SingleTransition = Exclude<OrderTransition, InvoicingTransition>;

/** Invoicing's move of an invoice's orders, as loaded (their status is what it was). */
type InvoicingTransition = ({ verb: "invoice" } | { verb: "uninvoice" }) & {
	orders: readonly { id: number; number: string; status: OrderStatus }[];
	/** Why, stored with each order's entry (in the language of whoever makes the change). */
	note: string;
};

/** Who does one of the tenant's orders (or nobody), on which day and at what time. */
export interface OrderPlan {
	id: number;
	engineerId: number | null;
	day: Temporal.PlainDate;
	/** `HH:MM`, in the user's time zone. */
	time: string;
	/** The last day of a job of several, `null` for one of a day; without it, it keeps its length. */
	until?: Temporal.PlainDate | null;
}

type Order = typeof order.$inferSelect;

/** The status, engineer and appointment stored together for Undo, with ISO timestamps. */
export type OrderDecision = {
	status: ManualOrderStatus;
	completedAt: string | null;
	engineerId: number | null;
	scheduledFor: string | null;
	scheduledUntil?: string | null;
};

/** Captures the decision or refuses a status the office cannot put back by hand. */
export function decisionOf(found: Order): OrderDecision {
	const { status, completedAt, engineerId, scheduledFor } = found;
	if (!isOneOf(orderTransitions.set.to, status))
		throw new Refused(orderTransitions.set.refusal(found));
	return {
		status,
		completedAt: completedAt?.toString() ?? null,
		engineerId,
		scheduledFor: scheduledFor?.toString() ?? null,
		scheduledUntil: found.scheduledUntil?.toString() ?? null,
	};
}

async function writeDecision(
	tx: Transaction,
	found: Order,
	values: Pick<Order, "status"> &
		Partial<Pick<Order, "completedAt" | "engineerId" | "scheduledFor" | "scheduledUntil">>,
	kind: "decision" | "undo",
) {
	if (isDoneOrder(found.status)) await refuseApprovedChange(tx, found.id);
	await tx.update(order).set(values).where(idInTenant(order, found.id));
	if (
		kind === "decision" ||
		found.status !== values.status ||
		replanned(found.scheduledFor, values.scheduledFor ?? null) ||
		(found.scheduledFor && values.scheduledFor === null)
	)
		await saveOrderParts({
			tx,
			order: found,
			kind,
			before: { status: found.status },
			status: values.status,
		}).catch(refusedWhole);
}

/** Puts an order's status, completion date, engineer and appointment back. Logs and mails nothing. */
export async function restoreDecision(
	tx: Transaction,
	id: number,
	to: OrderDecision,
): Promise<void> {
	const found = orNotFound(
		await tx.query.order.findFirst({ where: idInTenant(order, id) }),
		m.orders_not_found_plain(),
	);
	if (!can("set", found.status)) throw new Refused(orderTransitions.set.refusal(found));
	if (to.engineerId !== null && to.engineerId !== found.engineerId) {
		const problem = await assigneeProblem(to.engineerId, tx);
		if (problem) throw new Refused(problem);
	}
	await writeDecision(
		tx,
		found,
		{
			status: to.status,
			engineerId: to.engineerId,
			completedAt: to.completedAt === null ? null : Temporal.Instant.from(to.completedAt),
			scheduledUntil: to.scheduledUntil ? Temporal.Instant.from(to.scheduledUntil) : null,
			scheduledFor: to.scheduledFor === null ? null : Temporal.Instant.from(to.scheduledFor),
		},
		"undo",
	);
}

/** Moves one of the current tenant's orders, in `tx`. Resolves to the order it moved. */
export async function transitionOrder(
	tx: Transaction,
	transition: SingleTransition,
): Promise<{ id: number; number: string }>;
/** Moves the current tenant's orders of an invoice, in `tx`. */
export async function transitionOrder(
	tx: Transaction,
	transition: InvoicingTransition,
): Promise<void>;
export async function transitionOrder(
	tx: Transaction,
	transition: OrderTransition,
): Promise<{ id: number; number: string } | void> {
	if (transition.verb === "invoice" || transition.verb === "uninvoice") {
		return moveInvoiced(tx, transition);
	}
	const rule: TransitionRule = orderTransitions[transition.verb];
	const found = await tx.query.order.findFirst({ where: await scope(transition) });
	if (!found) {
		if (rule.by === "engineer") engineerOrderNotFound({ id: transition.id });
		error(404, m.orders_not_found_plain());
	}
	if (!can(transition.verb, found.status)) {
		throw new Refused(orderTransitions[transition.verb].refusal(found));
	}
	const moved = { id: found.id, number: found.number };

	const { status, columns } = await target(tx, transition, found);
	if (found.status === status && (rule.same ?? "skip") === "skip") {
		if (isDoneOrder(status)) await refuseApprovedChange(tx, found.id);
		return moved;
	}
	const at = Temporal.Now.instant();
	const completedAt = completion(rule.completedAt ?? "follows", status, found.completedAt, at);
	const values = {
		...columns,
		status,
		...(completedAt !== undefined && { completedAt }),
	};
	// Save hooks can read the decision and signed work in the same transaction.
	if (transition.verb === "accept") await decide(tx, found.id, null);
	if (transition.verb === "reject") await decide(tx, found.id, transition.reason);
	if (transition.verb === "complete") await signOff(tx, found.id, transition.signoff, at);
	await writeDecision(tx, found, values, "decision");
	await recordActivity(tx, {
		action: rule.action,
		subject: orderSubject(found),
		before: found,
		after: {
			...values,
			// Who signed it off for the customer, or why nobody did.
			...(transition.verb === "complete" && signedBy(transition.signoff)),
		},
		// The completion date follows from the status.
		...(completedAt !== undefined && { ignore: ["completedAt"] }),
		// Stored, in the language of whoever writes it, and shown to the customer.
		...(transition.verb === "reject" && { note: transition.reason }),
	});
	// Accepted and planned in one step: planned as the planner would, in the same transaction; the
	// reporter hears of it once, that it's planned.
	if (transition.verb === "accept" && transition.plan) {
		await transitionOrder(tx, { verb: "plan", id: found.id, ...transition.plan });
		return moved;
	}
	// The planner's move gives it a time; the others keep the one it has.
	const scheduledFor = ("scheduledFor" in columns && columns.scheduledFor) || found.scheduledFor;
	tellCustomer(found.id, {
		verb: transition.verb,
		from: found.status,
		to: status,
		replanned: replanned(found.scheduledFor, scheduledFor),
	});
	return moved;
}

/**
 * The status `transition` moves an order with `from` to, and the other columns it sets with it;
 * refuses a plan's engineer that can't be assigned.
 */
async function target(tx: Transaction, transition: SingleTransition, found: Order) {
	switch (transition.verb) {
		case "set":
			return { status: transition.to, columns: {} };
		case "accept":
		case "reject":
		case "depart":
		case "start":
		case "complete":
			return { status: orderTransitions[transition.verb].to[0], columns: {} };
		case "plan": {
			const { engineerId, day, time, until } = transition;
			if (engineerId !== null) {
				const problem = await assigneeProblem(engineerId, tx);
				if (problem) throw new Refused({ message: problem, path: ["engineerId"] });
			}
			const status = orderTransitions.plan.to(found.status, engineerId);
			const window = moveWindow(found, appointment(day, time), until);
			return { status, columns: { engineerId, ...window } };
		}
		default: {
			const unknown: never = transition;
			throw new Error(`Unknown transition: ${JSON.stringify(unknown)}`);
		}
	}
}

/** The order form's change of an order: the guard first, the form's own writes, then `finish()`. */
export interface OrderChange {
	/** The order as loaded; undefined for a new one. */
	readonly before: typeof order.$inferSelect | undefined;
	/** The status columns to write with the form's: its status and completion date. */
	readonly columns: { status: ManualOrderStatus; completedAt: Temporal.Instant | null };
	/**
	 * After the form's writes: asks the modules with the form's parts (also when the status stays),
	 * a refusal becoming the form's issues; then, for an edited order, its one `updated` entry.
	 */
	finish(
		saved: { id: number; number: string },
		extra: { form: OrderFormParts; before?: object; after: object },
	): Promise<void>;
}

/**
 * Starts the order form's change of one of the tenant's orders (`id`, or `null` for a new one) to
 * the status `to`, in `tx`: refuses one it can't change (a 404, invoiced, awaiting acceptance), and
 * one that changed since the form was filled from its `version`.
 */
export async function beginOrderChange(
	tx: Transaction,
	id: number | null,
	to: ManualOrderStatus,
	version?: number,
): Promise<OrderChange> {
	const before =
		id === null ? undefined : await tx.query.order.findFirst({ where: idInTenant(order, id) });
	if (id !== null && !before) error(404, m.orders_not_found_plain());
	if (before && version !== undefined) {
		await refuseIfChanged(tx, { type: "order", id: before.id }, version);
	}
	if (before && !can("set", before.status)) throw new Refused(orderTransitions.set.refusal(before));
	if (before && isDoneOrder(before.status)) await refuseApprovedChange(tx, before.id);
	const columns = {
		status: to,
		completedAt: completion("follows", to, before?.completedAt ?? null, Temporal.Now.instant())!,
	};
	return {
		before,
		columns,
		async finish(saved, { form, before: beforeExtra, after }) {
			const common = { tx, order: saved, status: to, form };
			await saveOrderParts(
				before
					? {
							...common,
							kind: "edit",
							before: { status: before.status, customerId: before.customerId },
						}
					: { ...common, kind: "create" },
			);
			if (!before) return;
			await recordActivity(tx, {
				action: "updated",
				subject: orderSubject(saved),
				before: { ...before, ...beforeExtra },
				after,
				// The completion date follows from the status.
				ignore: ["completedAt"],
			});
			const planned = (after as { scheduledFor?: Temporal.Instant | null }).scheduledFor;
			tellCustomer(before.id, {
				verb: "form",
				from: before.status,
				to,
				replanned: planned !== undefined && replanned(before.scheduledFor, planned),
			});
		},
	};
}

/**
 * Moves those of an invoice's orders that the verb moves from their status, with one entry each:
 * they stay done, so they keep their completion date (and get one if they had none).
 */
async function moveInvoiced(tx: Transaction, transition: InvoicingTransition) {
	const rule = orderTransitions[transition.verb];
	const moving = transition.orders.filter((each) => can(transition.verb, each.status));
	if (!moving.length) return;
	if (transition.verb === "invoice")
		await refusePendingInvoice(
			tx,
			moving.map((each) => each.id),
		);
	const [status] = rule.to;
	const where = idsInTenant(
		order,
		moving.map((each) => each.id),
	);
	await tx.update(order).set({ status }).where(where);
	await tx
		.update(order)
		.set({ completedAt: Temporal.Now.instant() })
		.where(and(where, isNull(order.completedAt)));
	for (const moved of moving) {
		// One of several orders: the refusal says which.
		await saveOrderParts({
			tx,
			order: moved,
			kind: "decision",
			before: { status: moved.status },
			status,
		}).catch((thrown: unknown) => {
			if (thrown instanceof Refused) {
				throw new Refused(
					m.orders_move_refused_for({ number: moved.number, reason: thrown.message }),
				);
			}
			throw thrown;
		});
		await recordActivity(tx, {
			action: rule.action,
			subject: orderSubject(moved),
			before: moved,
			after: { status },
			note: transition.note,
		});
	}
}

/**
 * The completion date a move to `status` writes, by its rule: kept while it stays done, set when
 * it becomes done, cleared otherwise ("follows"); the move's moment ("at"); or none (`undefined`).
 */
function completion(
	rule: "follows" | "at" | "untouched",
	status: OrderStatus,
	current: Temporal.Instant | null,
	at: Temporal.Instant,
) {
	if (rule === "untouched") return undefined;
	if (rule === "at") return at;
	return isDoneOrder(status) ? (current ?? at) : null;
}

/** What the activity log keeps of a sign-off. */
const signedBy = ({ signerName, unsignedReason }: SignedWork) =>
	signerName === null ? { unsignedReason } : { signedBy: signerName };

/**
 * Stores the work order's sign-off of a completed order, signed at `at`: the customer's name and
 * signature (or why there's none), and the engineer's, in their name as the tenant knows them (not
 * one the form sent).
 */
async function signOff(tx: Transaction, orderId: number, signed: SignedWork, at: Temporal.Instant) {
	const { organizationId, user } = currentTenant();
	const signoff = {
		...signed,
		// Signed after all, when it's completed again: the reason goes.
		unsignedReason: signed.unsignedReason ?? null,
		engineerName: (await currentEngineer()).name,
		userId: user.id,
		signedAt: at,
	};
	await tx
		.insert(orderSignoff)
		.values({ orderId, organizationId, ...signoff })
		.onConflictDoUpdate({ target: orderSignoff.orderId, set: signoff });
}

/** The order `transition` moves, as its actor may see it: the tenant's; the engineer's own. */
async function scope(transition: SingleTransition) {
	if (orderTransitions[transition.verb].by === "engineer")
		return engineerOrder({ id: transition.id });
	return idInTenant(order, transition.id);
}

/** Whether an order planned for `was` is now planned for another time, not none. */
const replanned = (was: Temporal.Instant | null, now: Temporal.Instant | null) =>
	now !== null && (was === null || !was.equals(now));

/** Mails the contact who reported the order of what `move` tells them, if anything. */
function tellCustomer(orderId: number, move: OrderMove) {
	const update = customerUpdate(move);
	if (update) tellReporter(orderId, update);
}

/** Notes on the order's request who decided, and when (and why, for a rejection). */
async function decide(tx: Transaction, orderId: number, rejectionReason: string | null) {
	const { user } = currentTenant();
	await tx
		.update(orderRequest)
		.set({
			decidedAt: Temporal.Now.instant(),
			decidedBy: isSystemUser(user) ? null : user.id,
			rejectionReason,
		})
		.where(and(eq(orderRequest.orderId, orderId), inTenant(orderRequest)));
}
