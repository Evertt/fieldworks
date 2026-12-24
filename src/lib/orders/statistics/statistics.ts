/** Adding a year's orders up for the statistics page: per month, type, customer and engineer. */
import { dayOf, fromMomentSeconds, momentSeconds, startOfDay } from "#lib/dates.ts";
import {
	doneOrderStatuses,
	type OrderStatus,
	orderStatuses,
	type OrderType,
	orderTypes,
} from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";

/** Raw epoch seconds so converting moments to local dates costs once per day, not per job. */
export interface CountedOrder {
	type: OrderType;
	status: OrderStatus;
	createdAt: number;
	completedAt: number | null;
	laborHours: number;
	customerId: number;
	customer: string;
	engineerId: number | null;
	engineer: string | null;
}

export type OrdersInMonth = { month: Temporal.PlainDate } & Record<OrderStatus, number>;

function median(values: number[]) {
	if (!values.length) return null;
	values.sort((a, b) => a - b);
	const middle = values.length >> 1;
	return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

/** A UTC day can straddle local days. Check both local midnights, also on clock changes. */
function localCalendar(first: Temporal.PlainDate) {
	const buckets = new Map<
		number,
		{ start: number; end: number; ordinal: number; month: number }[]
	>();
	return (seconds: number) => {
		const key = Math.floor(seconds / 86400);
		const bucket = buckets.get(key) ?? [];
		const known = bucket.find(({ start, end }) => start <= seconds && seconds < end);
		if (known) return known;
		const day = dayOf(fromMomentSeconds(seconds));
		const entry = {
			start: momentSeconds(startOfDay(day)),
			end: momentSeconds(startOfDay(day.add({ days: 1 }))),
			ordinal: first.until(day).days,
			month: day.month,
		};
		bucket.push(entry);
		buckets.set(key, bucket);
		return entry;
	};
}

type Counts = Map<number, { name: string; count: number; hours: number }>;
function count(rows: Counts, id: number, name: string, hours: number) {
	const item = rows.get(id) ?? { name, count: 0, hours: 0 };
	item.count++;
	item.hours += hours;
	rows.set(id, item);
}
const rounded = (n: number) => Math.round(n * 100) / 100;
function ranked(rows: Counts) {
	const names = new Set<string>();
	const repeated = new Set<string>();
	for (const { name } of rows.values()) {
		if (names.has(name)) repeated.add(name);
		names.add(name);
	}
	return [...rows]
		.map(([id, { name, count, hours }]) => ({
			name: repeated.has(name) ? name + " #" + id : name,
			count,
			hours: rounded(hours),
		}))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Fold bounded batches, retaining only groups and the values needed for exact medians. */
export function yearStatistics(year: number) {
	const local = localCalendar(new Temporal.PlainDate(year, 1, 1));
	const none = Object.fromEntries(orderStatuses.map((status) => [status, 0]));
	const months = Array.from(
		{ length: 12 },
		(_, i) => ({ month: new Temporal.PlainDate(year, i + 1, 1), ...none }) as OrdersInMonth,
	);
	const customers: Counts = new Map(),
		engineers: Counts = new Map();
	const types = orderTypes.map((type) => ({
		type,
		made: 0,
		done: 0,
		cancelled: 0,
		hours: 0,
		days: [] as number[],
	}));
	const byType = new Map(types.map((item) => [item.type, item]));
	let total = 0;
	function add(order: CountedOrder) {
		const { status, laborHours, completedAt } = order;
		const made = local(order.createdAt);
		total++;
		months[made.month - 1][status]++;
		count(customers, order.customerId, order.customer, laborHours);
		const group = byType.get(order.type)!;
		group.made++;
		group.hours += laborHours;
		if (status === "cancelled") group.cancelled++;
		if (!isOneOf(doneOrderStatuses, status)) return;
		group.done++;
		if (completedAt !== null && completedAt >= order.createdAt)
			group.days.push(local(completedAt).ordinal - made.ordinal);
		if (order.engineerId !== null && order.engineer !== null)
			count(engineers, order.engineerId, order.engineer, laborHours);
	}
	return {
		add,
		result: () => ({
			total,
			months,
			types: types
				.filter((item) => item.made)
				.map(({ days, hours, ...item }) => ({
					...item,
					hours: rounded(hours),
					days: median(days),
				})),
			customers: ranked(customers)
				.slice(0, 10)
				.map(({ count, ...item }) => ({ ...item, made: count })),
			engineers: ranked(engineers).map(({ count, ...item }) => ({ ...item, done: count })),
		}),
	};
}
