/** Adding a year's orders up for the statistics page: per month, type, customer and engineer. */
import { dayOf } from "#lib/dates.ts";
import {
	doneOrderStatuses,
	type OrderStatus,
	orderStatuses,
	type OrderType,
	orderTypes,
} from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";

/** What's counted of an order. */
export interface CountedOrder {
	type: OrderType;
	status: OrderStatus;
	createdAt: Temporal.Instant;
	completedAt: Temporal.Instant | null;
	laborHours: number;
	customer: string;
	engineer: string | null;
}

/** The orders made in a month, by their status now. */
export type OrdersInMonth = { month: Temporal.PlainDate } & Record<OrderStatus, number>;

/** How many of the busiest customers are named. */
const BUSIEST = 10;

const isDone = (order: CountedOrder) => isOneOf(doneOrderStatuses, order.status);
const hours = (orders: readonly CountedOrder[]) =>
	Math.round(orders.reduce((sum, order) => sum + order.laborHours, 0) * 100) / 100;

function median(values: number[]) {
	if (!values.length) return null;
	const sorted = values.toSorted((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The orders made in the months of `year`, with zeroes for a month without. */
export function perMonth(orders: readonly CountedOrder[], year: number): OrdersInMonth[] {
	const none = Object.fromEntries(orderStatuses.map((status) => [status, 0]));
	const months = Array.from(
		{ length: 12 },
		(_, i) => ({ month: new Temporal.PlainDate(year, i + 1, 1), ...none }) as OrdersInMonth,
	);
	for (const { createdAt, status } of orders) {
		const day = dayOf(createdAt);
		if (day.year === year) months[day.month - 1][status] += 1;
	}
	return months;
}

/** Per type that was used: how many were made, done and cancelled, the hours, and the days it took. */
export const perType = (orders: readonly CountedOrder[]) =>
	orderTypes.flatMap((type) => {
		const theirs = orders.filter((order) => order.type === type);
		if (!theirs.length) return [];
		const done = theirs.filter(isDone);
		return [
			{
				type,
				made: theirs.length,
				done: done.length,
				cancelled: theirs.filter(({ status }) => status === "cancelled").length,
				hours: hours(theirs),
				/** The median of the days from making it to completing it; none without one done. */
				days: median(
					done.flatMap(({ createdAt, completedAt }) =>
						completedAt ? [Math.max(0, dayOf(createdAt).until(dayOf(completedAt)).days)] : [],
					),
				),
			},
		];
	});

/** The customers with the most orders. */
export const busiest = (orders: readonly CountedOrder[]) =>
	[...Map.groupBy(orders, (order) => order.customer)]
		.map(([name, theirs]) => ({ name, made: theirs.length, hours: hours(theirs) }))
		.toSorted((a, b) => b.made - a.made || a.name.localeCompare(b.name))
		.slice(0, BUSIEST);

/** What each engineer did of them, the most first. */
export const perEngineer = (orders: readonly CountedOrder[]) =>
	[
		...Map.groupBy(
			orders.filter((order) => order.engineer !== null && isDone(order)),
			(order) => order.engineer!,
		),
	]
		.map(([name, theirs]) => ({ name, done: theirs.length, hours: hours(theirs) }))
		.toSorted((a, b) => b.done - a.done || a.name.localeCompare(b.name));
