/**
 * Who works on orders, and on which days: an order's crew is its engineer and their colleagues
 * (`colleagues.ts`), each with the days of a job of several that they work on it
 * (`order_worker_days`; every day without a row). A job's days run from `scheduledFor` to
 * `scheduledUntil` (`jobSpan()`), and someone's own are always among them. So what's asked of a day
 * finds its orders with `plannedOn()`, reads their crews with `crewOf()`, and asks `crewOn()` who is
 * there.
 */
import { and, asc, eq, gt, gte, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { orderSubject } from "#lib/activity/index.ts";
import type { DateRange } from "#lib/components/data-table/ranges.ts";
import { startOfDay } from "#lib/dates.ts";
import { formatDate } from "#lib/i18n/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, engineersOwn, inTenant, isOn, sameTenant } from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { inList, insertRows } from "#lib/server/db/parameters.ts";
import { engineer, order, orderWorkerDays } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import {
	type CrewMember,
	type DaySpan,
	inSpan,
	jobSpan,
	type Planned,
	spanLength,
	type WorkerDays,
	workerSpan,
	worksOn,
} from "../appointment.ts";
import { editableOrder } from "./colleagues.ts";

/**
 * For a query on `order`: it takes one of the days of any of `ranges`, in the user's time zone. An
 * open end has no limit, and `null` is the orders without a day: a date filter's ranges.
 */
export const plannedIn = (ranges: readonly (DateRange | null)[]) =>
	or(
		...ranges.map((range) => {
			if (range === null) return isNull(order.scheduledFor);
			const start = range.from === null ? null : startOfDay(Temporal.PlainDate.from(range.from));
			const end =
				range.to === null ? null : startOfDay(Temporal.PlainDate.from(range.to).add({ days: 1 }));
			return and(
				isNotNull(order.scheduledFor),
				end ? lt(order.scheduledFor, end) : undefined,
				start ? or(gte(order.scheduledFor, start), gt(order.scheduledUntil, start)) : undefined,
			);
		}),
	);

/** For a query on `order`: it takes one of the days `from` to `until` (`plannedIn()`). */
export const plannedOn = ({ from, until }: DaySpan) =>
	plannedIn([{ from: from.toString(), to: until.toString() }]);

/** Who works on each of the orders: its engineer first, then their colleagues by name. */
export async function crewOf(orderIds: readonly number[], runner: Runner = db) {
	const crews = new Map<number, (CrewMember & { name: string })[]>(orderIds.map((id) => [id, []]));
	if (!orderIds.length) return crews;
	const rows = await runner
		.select({
			orderId: order.id,
			id: engineer.id,
			name: engineer.name,
			fromDay: orderWorkerDays.fromDay,
			untilDay: orderWorkerDays.untilDay,
		})
		.from(order)
		.innerJoin(engineer, and(sameTenant(engineer, order), isOn(engineer.id)))
		.leftJoin(
			orderWorkerDays,
			and(
				sameTenant(orderWorkerDays, order),
				eq(orderWorkerDays.orderId, order.id),
				eq(orderWorkerDays.engineerId, engineer.id),
			),
		)
		.where(and(inTenant(order), inList(order.id, orderIds)))
		.orderBy(asc(order.id), sql`${engineer.id} is not ${order.engineerId}`, asc(engineer.name));
	for (const { orderId, id, name, fromDay, untilDay } of rows) {
		const days = fromDay === null || untilDay === null ? null : { fromDay, untilDay };
		crews.get(orderId)?.push({ id, name, days });
	}
	return crews;
}

/** The signed-in engineer's days on each of the orders where those aren't all of its days. */
export async function myDaysOn(orderIds: readonly number[], runner: Runner = db) {
	const own = await runner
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

/** Whether the signed-in engineer works on an order of theirs on `day` (`worksOn()`). */
export async function engineerWorksOn(
	job: Planned & { id: number },
	day: Temporal.PlainDate,
	runner: Runner = db,
) {
	return worksOn(job, (await myDaysOn([job.id], runner)).get(job.id), day);
}

/** Who works on the job from which day until which. */
export interface WorkerSpan extends DaySpan {
	engineerId: number;
}

/** Sets which of the order's days its engineers work on it. Answers its number. */
export const setWorkerDays = (id: number, spans: readonly WorkerSpan[], version: number) =>
	db.transaction(async (tx) => {
		const { organizationId } = currentTenant();
		const found = await editableOrder(tx, id, version);
		if (!found.scheduledFor) throw new Refused(m.orders_days_not_planned());
		const job = jobSpan(found.scheduledFor, found.scheduledUntil);
		const crew = (await crewOf([id], tx)).get(id)!;
		const chosen = new Map(spans.map((one) => [one.engineerId, one]));
		if (
			chosen.size !== spans.length ||
			spans.some((one) => !crew.some((c) => c.id === one.engineerId))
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
		const daysIn = (span?: DaySpan): WorkerDays | null => {
			if (!span) return null;
			const days = {
				fromDay: job.from.until(span.from).days,
				untilDay: job.from.until(span.until).days,
			};
			// Someone there every day needs no days of their own, also when the job gets longer.
			return days.fromDay === 0 && days.untilDay === spanLength(job) - 1 ? null : days;
		};
		const after = crew.map((one) => ({ ...one, days: daysIn(chosen.get(one.id)) }));
		/** By who and which days, as the log's formatter reads it (`#lib/activity/subjects.ts`). */
		const logged = (members: typeof crew) =>
			members.flatMap(({ id: engineerId, name, days }) => {
				if (!days) return [];
				const { from, until } = workerSpan(job, days);
				return [{ engineerId, name, ...days, from: from.toString(), until: until.toString() }];
			});
		const changed = await recordActivity(tx, {
			action: "updated",
			subject: orderSubject(found),
			before: { workerDays: logged(crew) },
			after: { workerDays: logged(after) },
		});
		if (!changed) return found.number;
		await tx.delete(orderWorkerDays).where(
			and(
				eq(orderWorkerDays.orderId, id),
				inTenant(orderWorkerDays),
				inList(
					orderWorkerDays.engineerId,
					crew.map((one) => one.id),
				),
			),
		);
		await insertRows(
			tx,
			orderWorkerDays,
			after.flatMap(({ id: engineerId, days }) =>
				days ? [{ organizationId, orderId: id, engineerId, ...days }] : [],
			),
		);
		return found.number;
	});
