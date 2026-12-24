/**
 * Setting automations off and carrying them out. What sets one off (an order's step, an own
 * status, the daily run for a date) queues a run per order in its own transaction; once that has
 * committed each run is carried out, as the system: its status and alert in a transaction, then its
 * mail outside one. A run is claimed first, so it never mails twice. One that fails keeps why, for
 * the settings page. The daily run picks up what a stopped server left queued.
 */
import { ORIGIN } from "$app/env/private";
import { getRequestEvent } from "$app/server";
import { and, eq, gte, lt, or, sql } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { dayOf, startOfDay } from "#lib/dates.ts";
import type { DailyReport, DailyRun } from "#lib/jobs/extensions.ts";
import { isDoneOrder, openOrderStatuses, type OrderStatus } from "#lib/models.ts";
import { findEngineerOrder } from "#lib/orders/server/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import {
	asSystem,
	currentTenant,
	idInTenant,
	inTenant,
	sameTenant,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { order } from "#lib/server/db/schema.ts";
import { afterCommit } from "#lib/server/db/serialize.ts";
import { sendMail } from "#lib/server/mail/index.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { inServerZone } from "#lib/server/time-zone.ts";

import { CATCH_UP_DAYS } from "../model.ts";
import { mailsFor } from "./mail.ts";
import { giveStatus } from "./progress.ts";
import { automation, automationCustomer, automationRun } from "./schema.ts";

type Occasion = { key: string; note?: string | null } & (
	| { trigger: "order"; status: OrderStatus }
	| { trigger: "status"; statusId: number }
);

/** The web address its mails link to, read while the request runs. */
const origin = () => ORIGIN || getRequestEvent().url.origin;

/** The same intersection for event and calendar triggers. Both tables are in the outer query. */
function matches(tx: Transaction | typeof db) {
	const customer = tx
		.select({ id: automationCustomer.id })
		.from(automationCustomer)
		.where(
			and(
				sameTenant(automationCustomer, automation),
				eq(automationCustomer.automationId, automation.id),
				eq(automationCustomer.customerId, order.customerId),
			),
		);
	return and(
		sql`(json_array_length(${automation.onlyTypes})=0 or ${order.type} in (select value from json_each(${automation.onlyTypes})))`,
		sql`(json_array_length(${automation.onlyPriorities})=0 or ${order.priority} in (select value from json_each(${automation.onlyPriorities})))`,
		or(eq(automation.limitCustomers, false), sql`exists ${customer}`),
	);
}

/** Queues the automations `occasion` sets off for an order, in `tx`, and has them carried out. */
export async function queue(tx: Transaction, orderId: number, occasion: Occasion) {
	const waiting = await tx
		.select({ id: automation.id })
		.from(automation)
		.innerJoin(order, and(sameTenant(order, automation), eq(order.id, orderId)))
		.where(
			and(
				inTenant(automation),
				eq(automation.enabled, true),
				eq(automation.trigger, occasion.trigger),
				occasion.trigger === "order"
					? eq(automation.orderStatus, occasion.status)
					: eq(automation.statusId, occasion.statusId),
				matches(tx),
			),
		);
	if (!waiting.length) return;
	const { organizationId } = currentTenant();
	const runs: number[] = [];
	for (const { id } of waiting) {
		const [run] = await tx
			.insert(automationRun)
			.values({
				organizationId,
				automationId: id,
				orderId,
				key: `${occasion.trigger}:${occasion.key}`,
				note: occasion.note ?? null,
				state: "queued",
			})
			.onConflictDoNothing()
			.returning({ id: automationRun.id });
		if (run) runs.push(run.id);
	}
	carryOut(runs);
}

/**
 * Gives an order a status for a person, in `tx`, and sets off the automations waiting for it. One
 * an automation gives sets off none: they don't set each other off.
 */
async function setStatus(
	tx: Transaction,
	to: { id: number; number: string },
	input: { statusId: number; note: string | null },
	by: "office" | "engineer",
) {
	const { id } = await giveStatus(tx, to, input, by);
	await queue(tx, to.id, { trigger: "status", key: String(id), ...input });
}

/** The office gives the tenant's order `orderId` a status. Answers its number. */
export const giveInOffice = (
	orderId: number,
	input: { statusId: number; note: string | null },
): Promise<string> =>
	db.transaction(async (tx) => {
		const found = orNotFound(
			await tx
				.select({ id: order.id, number: order.number })
				.from(order)
				.where(idInTenant(order, orderId)),
			m.orders_not_found_plain(),
		);
		await setStatus(tx, found, input, "office");
		return found.number;
	});

/** The signed-in engineer gives one of their orders a status. Answers its number. */
export const giveInField = (
	orderId: number,
	input: { statusId: number; note: string | null },
): Promise<string> =>
	db.transaction(async (tx) => {
		const found = await findEngineerOrder(tx, { id: orderId });
		if (isDoneOrder(found.status)) throw new Refused(m.automations_order_done());
		await setStatus(tx, found, input, "engineer");
		return found.number;
	});

/** Carries the queued `runs` out once the running transaction has committed, as the system. */
function carryOut(runs: readonly number[]) {
	const { user: _user, ...tenant } = currentTenant();
	const from = origin();
	afterCommit(async () => {
		await inServerZone(() =>
			asSystem(tenant, async () => {
				for (const run of runs) await perform(run, from);
			}),
		);
	});
}

/** Carries out one queued run; one already claimed is left alone. Answers whether it was done. */
async function perform(id: number, from: string): Promise<boolean> {
	// Claim pessimistically. A crash during SMTP leaves an explicit uncertain outcome, never a success or a second delivery.
	const [run] = await db
		.update(automationRun)
		.set({ state: "failed", problem: m.automations_interrupted() })
		.where(and(idInTenant(automationRun, id), eq(automationRun.state, "queued")))
		.returning();
	if (!run) return false;
	try {
		const rule = await db.query.automation.findFirst({
			where: idInTenant(automation, run.automationId),
		});
		const job = await db.query.order.findFirst({ where: idInTenant(order, run.orderId) });
		// Deleted meanwhile, and the run with it.
		if (!rule || !job) return false;
		if (!rule.enabled) throw new Error(m.automations_disabled_run());
		const mails = await mailsFor(rule, job, { key: run.key, note: run.note, origin: from });
		const { setStatusId } = rule;
		if (setStatusId || rule.alert) {
			await db.transaction(async (tx) => {
				if (setStatusId) {
					await giveStatus(tx, job, { statusId: setStatusId, note: null }, "automation");
				}
				if (rule.alert) {
					await recordActivity(tx, {
						action: "alerted",
						subject: { type: "automation_run", id: run.id, label: rule.name },
						parent: orderSubject(job),
					});
				}
			});
		}
		if (rule.body && !mails.length) throw new Error(m.automations_nobody_to_mail());
		const failures: string[] = [];
		for (const mail of mails) {
			try {
				await sendMail(mail);
			} catch (error) {
				failures.push(error instanceof Error ? error.message : String(error));
			}
		}
		if (failures.length) throw new Error(failures.join("\n"));
		await db
			.update(automationRun)
			.set({ state: "done", problem: null })
			.where(idInTenant(automationRun, id));
		return true;
	} catch (error) {
		console.error(`Automation ${run.automationId} failed for order ${run.orderId}:`, error);
		await db
			.update(automationRun)
			.set({ state: "failed", problem: error instanceof Error ? error.message : String(error) })
			.where(idInTenant(automationRun, id));
		return false;
	}
}

/**
 * The tenant's daily job: the automations of a date, for the orders whose day it is (or was, in the
 * last days the job may have missed, though never from before the automation was made). A date
 * planned or made counts while the order is open. Then every run still queued.
 */
export async function runDates({ today }: DailyRun): Promise<DailyReport> {
	const { organizationId } = currentTenant();
	const dated = await db
		.select()
		.from(automation)
		.where(and(inTenant(automation), eq(automation.enabled, true), eq(automation.trigger, "date")));
	for (const rule of dated) {
		if (!rule.dateField) continue;
		const field = order[rule.dateField];
		const day = today.subtract({ days: rule.days });
		const caughtUp = today.subtract({ days: CATCH_UP_DAYS - 1 });
		const made = dayOf(rule.createdAt);
		const since = (Temporal.PlainDate.compare(caughtUp, made) > 0 ? caughtUp : made).subtract({
			days: rule.days,
		});
		const due = await db
			.select({ id: order.id, at: field })
			.from(order)
			.innerJoin(
				automation,
				and(
					sameTenant(order, automation),
					eq(automation.id, rule.id),
					eq(automation.enabled, true),
				),
			)
			.where(
				and(
					inTenant(order),
					gte(field, startOfDay(since)),
					lt(field, startOfDay(day.add({ days: 1 }))),
					rule.dateField === "completedAt"
						? undefined
						: inList(order.status, [...openOrderStatuses]),
					matches(db),
				),
			);
		for (const { id, at } of due) {
			if (!at) continue;
			const target = dayOf(at);
			// A missed advance reminder for a visit that is already here is misleading.
			if (rule.days < 0 && Temporal.PlainDate.compare(target, today) <= 0) continue;
			await db
				.insert(automationRun)
				.values({
					organizationId,
					automationId: rule.id,
					orderId: id,
					// Its date moved: its day comes again.
					key: `date:${target.toString()}`,
					state: "queued",
				})
				.onConflictDoNothing();
		}
	}
	const queued = await db
		.select({ id: automationRun.id })
		.from(automationRun)
		.where(and(inTenant(automationRun), eq(automationRun.state, "queued")));
	if (!queued.length) return {};
	const from = origin();
	let done = 0;
	for (const { id } of queued) if (await perform(id, from)) done++;
	return { "automations.runs": done };
}
