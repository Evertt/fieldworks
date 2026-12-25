/**
 * Jobs of several days, and which of those days each of their engineers works on them
 * (`order_worker_days`; all of them without a row). A job's days run from `scheduledFor` to
 * `scheduledUntil` (`jobSpan()`); someone's own are always among them (`workerSpan()`), so what's
 * asked of a day finds its orders with `plannedOn()`, then leaves out who isn't there that day.
 */
import { and, asc, eq, gt, gte, lt, or } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import { startOfDay } from "#lib/dates.ts";
import { formatDate } from "#lib/i18n/index.ts";
import { isAwaitingAcceptance, isEditableOrder } from "#lib/models.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { refuseIfChanged } from "#lib/server/activity/version.ts";
import {
	currentTenant,
	engineersOwn,
	idInTenant,
	idsInTenant,
	inTenant,
} from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { inList, insertRows } from "#lib/server/db/parameters.ts";
import { engineer, order, orderWorkerDays } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { type DaySpan, inSpan, jobSpan, spanLength, workerSpan } from "../appointment.ts";
import { acceptFirst, notEditable } from "../lifecycle.ts";
import { colleaguesOf } from "./colleagues.ts";

/** For a query on `order`: it takes one of the days `from` to `until`, in the user's time zone. */
export function plannedOn({ from, until }: DaySpan) {
	const start = startOfDay(from);
	return and(
		lt(order.scheduledFor, startOfDay(until.add({ days: 1 }))),
		or(gte(order.scheduledFor, start), gt(order.scheduledUntil, start)),
	)!;
}

/** The days of their own that engineers have on the orders. */
export const workerDaysOf = (orderIds: readonly number[], runner: Runner = db) =>
	runner
		.select({
			orderId: orderWorkerDays.orderId,
			engineerId: orderWorkerDays.engineerId,
			fromDay: orderWorkerDays.fromDay,
			untilDay: orderWorkerDays.untilDay,
		})
		.from(orderWorkerDays)
		.where(and(inTenant(orderWorkerDays), inList(orderWorkerDays.orderId, orderIds)))
		.orderBy(asc(orderWorkerDays.orderId), asc(orderWorkerDays.engineerId));

/** The signed-in engineer's days on each of the orders where those aren't all of its days. */
export async function myDaysOn(orderIds: readonly number[]) {
	const own = await db
		.select({
			orderId: orderWorkerDays.orderId,
			fromDay: orderWorkerDays.fromDay,
			untilDay: orderWorkerDays.untilDay,
		})
		.from(orderWorkerDays)
		.where(
			and(
				inTenant(orderWorkerDays),
				inList(orderWorkerDays.orderId, orderIds),
				await engineersOwn(orderWorkerDays.engineerId),
			),
		);
	return new Map(own.map(({ orderId, ...days }) => [orderId, days]));
}

/** Leaves those of `jobs` that engineer `engineerId` works on that very day. */
export async function thereOn<
	T extends {
		id: number;
		scheduledFor: Temporal.Instant | null;
		scheduledUntil: Temporal.Instant | null;
	},
>(jobs: readonly T[], engineerId: number, day: Temporal.PlainDate, runner: Runner = db) {
	const own = new Map(
		(
			await workerDaysOf(
				jobs.map((job) => job.id),
				runner,
			)
		)
			.filter((days) => days.engineerId === engineerId)
			.map((days) => [days.orderId, days]),
	);
	return jobs.filter(
		(job) =>
			job.scheduledFor &&
			inSpan(workerSpan(jobSpan(job.scheduledFor, job.scheduledUntil), own.get(job.id)), day),
	);
}

/** Who works on the job from which day until which. */
export interface WorkerSpan extends DaySpan {
	engineerId: number;
}

/** Sets which of the order's days its engineers work on it. Answers its number. */
export const setWorkerDays = (id: number, spans: readonly WorkerSpan[], version?: number) =>
	db.transaction(async (tx) => {
		const { organizationId } = currentTenant();
		const found = orNotFound(
			await tx.query.order.findFirst({ where: idInTenant(order, id) }),
			m.orders_not_found_plain(),
		);
		if (isAwaitingAcceptance(found.status)) throw new Refused(acceptFirst(found.number));
		if (!isEditableOrder(found.status)) throw new Refused(notEditable(found.number, "changed"));
		if (version !== undefined) await refuseIfChanged(tx, { type: "order", id }, version);
		if (!found.scheduledFor) throw new Refused(m.orders_days_not_planned());
		const job = jobSpan(found.scheduledFor, found.scheduledUntil);
		const team = new Set([
			found.engineerId,
			...(await colleaguesOf([id], tx)).map((one) => one.id),
		]);
		if (
			new Set(spans.map((one) => one.engineerId)).size !== spans.length ||
			spans.some((one) => !team.has(one.engineerId))
		)
			throw new Refused(m.common_save_changed());
		if (
			spans.some(
				({ from, until }) =>
					!inSpan(job, from) || !inSpan(job, until) || Temporal.PlainDate.compare(until, from) < 0,
			)
		)
			throw new Refused(
				m.orders_days_outside({ from: formatDate(job.from), until: formatDate(job.until) }),
			);
		const rows = spans
			.map(({ engineerId, from, until }) => ({
				engineerId,
				fromDay: job.from.until(from).days,
				untilDay: job.from.until(until).days,
			}))
			// Someone there every day needs no days of their own, also when the job gets longer.
			.filter((days) => days.fromDay > 0 || days.untilDay < spanLength(job) - 1);

		const had = await workerDaysOf([id], tx);
		await tx
			.delete(orderWorkerDays)
			.where(and(eq(orderWorkerDays.orderId, id), inTenant(orderWorkerDays)));
		await insertRows(
			tx,
			orderWorkerDays,
			rows.map((days) => ({ organizationId, orderId: id, ...days })),
		);
		const named = [...new Set([...had, ...rows].map((days) => days.engineerId))];
		const names = new Map(
			named.length
				? (
						await tx
							.select({ id: engineer.id, name: engineer.name })
							.from(engineer)
							.where(idsInTenant(engineer, named))
					).map((one) => [one.id, one.name])
				: [],
		);
		/** As the log shows it, e.g. "Erik: 5 Oct 2026 – 6 Oct 2026". */
		const said = (days: readonly { engineerId: number; fromDay: number; untilDay: number }[]) =>
			days
				.map((each) => {
					const { from, until } = workerSpan(job, each);
					return `${names.get(each.engineerId)}: ${formatDate.range(from, until)}`;
				})
				.sort()
				.join(", ") || null;
		await recordActivity(tx, {
			action: "updated",
			subject: orderSubject(found),
			before: { workerDays: said(had) },
			after: { workerDays: said(rows) },
		});
		return found.number;
	});
