import { and, asc, isNull, ne } from "drizzle-orm";
import * as v from "valibot";

import { mondayOf } from "#lib/dates.ts";
import { absencesBetween } from "#lib/engineers/server/index.ts";
import { openOrderStatuses } from "#lib/models.ts";
import type { DaySpan } from "#lib/orders/index.ts";
import {
	crewOf,
	listedUnitsOf,
	orderPlan,
	type OrderPlan,
	orderByNumber,
	plannedOn,
	withFirstUnit,
} from "#lib/orders/server/index.ts";
import { date, hiddenInt, id } from "#lib/schema.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, engineer, equipmentCategory, order } from "#lib/server/db/schema.ts";
import { refreshRequested } from "#lib/server/lists/index.ts";
import { live, readAt } from "#lib/server/live.ts";
import { runOperation } from "#lib/server/undo/run.ts";

import { byPriorityThenAge } from "./board/board.ts";
import { monthSpan } from "./calendar/calendar.ts";
import { moveFields, scheduleFields } from "./form/schedule-schema.ts";
import { command, form, query } from "./remote-functions.ts";
import { arrange, positions } from "./server/stops.ts";

/** What a card on the board shows of an order. */
const cardColumns = () => ({
	version: editVersion("order", order.id),
	id: order.id,
	number: order.number,
	type: order.type,
	status: order.status,
	priority: order.priority,
	description: order.description,
	engineerId: order.engineerId,
	scheduledFor: order.scheduledFor,
	scheduledUntil: order.scheduledUntil,
	createdAt: order.createdAt,
	customer: { id: customer.id, name: customer.name },
});

/** The tenant's engineers, for the rows and names on the board and the calendar. */
const engineers = () =>
	db
		.select({
			id: engineer.id,
			name: engineer.name,
			specialty: engineer.specialty,
			active: engineer.active,
		})
		.from(engineer)
		.where(inTenant(engineer))
		.orderBy(asc(engineer.name));

/**
 * What the board shows of its orders: their first unit and how many they have (as `withFirstUnit()`
 * has them, for the card), and the specialties that service their units' categories
 * (`specialties`, first unit first, `null` for a category without one): whose engineers the
 * schedule dialog lists first. One query for both.
 */
async function forBoard<T extends { id: number }>(orders: T[]) {
	const ids = orders.map((row) => row.id);
	const [units, crews] = await Promise.all([
		listedUnitsOf(ids, { columns: { specialty: equipmentCategory.specialty } }),
		crewOf(ids),
	]);
	return orders.map((row) => {
		const own = units.get(row.id) ?? [];
		// As `withFirstUnit()` has it, for the card.
		const [first] = own.map((unit) => {
			const { specialty: _, ...listed } = unit;
			return listed;
		});
		return {
			...row,
			unit: first ?? null,
			unitCount: own.length,
			/** Who works on it, and on which of its days: it's in their rows. */
			crew: crews.get(row.id) ?? [],
			specialties: own.map((unit) => unit.specialty),
		};
	});
}

/** The tenant's orders that take one of `days`, except cancelled ones. */
const scheduledIn = (days: DaySpan) =>
	db
		.select(cardColumns())
		.from(order)
		.innerJoin(...tenantJoin(customer, order.customerId))
		.where(
			and(
				inTenant(order),
				// The days in the user's time zone.
				plannedOn(days),
				ne(order.status, "cancelled"),
			),
		)
		.orderBy(asc(order.scheduledFor), asc(order.id));

/** The records the board shows: a change to any of them outdates it. */
const boardTypes = ["order", "engineer", "customer"] as const;

/**
 * The week starting on the Monday of `day` (`yyyy-mm-dd`): the tenant's engineers, the orders
 * scheduled in it (except cancelled ones), and the backlog of open orders without a date, and when
 * when it was read (`readAt`).
 */
export const getSchedule = query(date(m.schedule_week_required), async (day) => {
	const readTime = readAt();
	const start = mondayOf(day);
	const week = { from: start, until: start.add({ days: 6 }) };

	const [team, orders, backlog] = await Promise.all([
		engineers(),
		scheduledIn(week).then(forBoard),
		db
			.select(cardColumns())
			.from(order)
			.innerJoin(...tenantJoin(customer, order.customerId))
			.where(
				and(inTenant(order), isNull(order.scheduledFor), inList(order.status, openOrderStatuses)),
			)
			.then(forBoard),
	]);
	return {
		stops: await positions(
			db,
			orders.map((job) => job.id),
		),
		start,
		engineers: team,
		absences: await absencesBetween(start, start.add({ days: 6 })),
		orders,
		backlog: backlog.sort(byPriorityThenAge),
		readAt: readTime,
	};
});

/** One of the tenant's orders as the schedule dialog plans it, from the order's own page. */
export const getScheduleOrder = query(v.string(), async (number) => {
	const [team, found] = await Promise.all([
		engineers(),
		orderByNumber(number, (where) =>
			db
				.select(cardColumns())
				.from(order)
				.innerJoin(...tenantJoin(customer, order.customerId))
				.where(where)
				.then(forBoard),
		),
	]);
	return { engineers: team, order: found };
});

/**
 * The calendar of the month `day` (`yyyy-mm-dd`) is in: its first day (`month`), the orders
 * scheduled in its six weeks (except cancelled ones; the days around the month included) and the
 * tenant's engineers. The server sets the range, so no request loads more than six weeks.
 */
export const getScheduleMonth = query(date(m.schedule_date_required), async (day) => {
	const readTime = readAt();
	const range = monthSpan(day);
	const [team, planned] = await Promise.all([engineers(), scheduledIn(range).then(withFirstUnit)]);
	const crews = await crewOf(planned.map((row) => row.id));
	const orders = planned.map((row) => ({ ...row, crew: crews.get(row.id) ?? [] }));
	return { month: day.with({ day: 1 }), engineers: team, orders, readAt: readTime };
});

/**
 * When the board's records last changed (epoch ms, 0 if not since the server started), sent again
 * on each change, so an open board refreshes `getSchedule` (and an open month `getScheduleMonth`)
 * when someone else plans an order, an engineer completes one, or an order comes in.
 */
export const watchSchedule = query.live(() => live(boardTypes));

/**
 * Plans an order of the current tenant (see `transitionOrder()`'s `plan`): refused with what's
 * wrong (it isn't open, the engineer, a shortage of stock); a 404 if there's no such order. Answers
 * whether that changed it, with its Undo or why there's none.
 */
const plan = ({ day, until, ...input }: OrderPlan & { version?: number }) =>
	runOperation(orderPlan, {
		...input,
		day: day.toString(),
		...(until !== undefined && { until: until?.toString() ?? null }),
	});

/** The schedule dialog: plans an order, with the problems shown at its fields. */
export const scheduleOrder = form(
	v.object({ id: id(), version: v.optional(hiddenInt()), ...scheduleFields }),
	async (input) => {
		const result = await plan({ ...input, version: input.version ?? 0 });
		await refreshRequested(getSchedule);
		return result;
	},
);

/** A drag and drop move; the client shows it right away and undoes it on an error. */
export const moveOrder = command(v.object(moveFields), async (input) => {
	const result = await plan(input);
	await refreshRequested(getSchedule);
	return result;
});

export const arrangeVisits = form(
	v.object({
		engineerId: id(),
		day: date(),
		stops: v.pipe(v.array(v.object({ before: id(), after: id() })), v.minLength(2)),
	}),
	async ({ engineerId, day, stops }) => {
		await arrange(engineerId, day, stops);
		await refreshRequested(getSchedule);
	},
);
