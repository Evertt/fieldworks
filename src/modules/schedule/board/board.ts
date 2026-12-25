/**
 * Week maths and grouping for the dispatch board. Days are `Temporal.PlainDate`s, an order's the
 * day of its moment in the user's time zone, and weeks run Monday to Sunday.
 */
import { isDay } from "#lib/dates.ts";
import { dateFormatter, formatDate } from "#lib/i18n/index.ts";
import {
	engineerWorkStatuses,
	type OrderPriority,
	orderPriorities,
	type OrderStatus,
} from "#lib/models.ts";
import {
	type CrewMember,
	crewOn,
	type DaySpan,
	daysOf,
	inSpan,
	memberSpan,
	movedWindow,
	plannedStatus,
} from "#lib/orders/index.ts";

import type { getSchedule } from "../schedule.remote.ts";

/** What the schedule query returns for a week, and one of its orders. */
export type Schedule = Awaited<ReturnType<typeof getSchedule>>;
export type ScheduleOrder = Schedule["orders"][number];

/** When an order from the backlog is planned, unless another time is chosen. */
export const DEFAULT_TIME = "09:00";

/** Orders per engineer per day before the day counts as full; more is over-booked. */
const DAILY_CAPACITY = 3;

/** The day `value` (`yyyy-mm-dd`, as in the `?week=` search param) stands for, if it's one. */
export const parseDay = (value: string | null | undefined) =>
	isDay(value) ? Temporal.PlainDate.from(value) : undefined;

/** The seven days of the week starting at `start`. */
export const weekDays = (start: Temporal.PlainDate) =>
	Array.from({ length: 7 }, (_, i) => start.add({ days: i }));

const shortDay = dateFormatter({ weekday: "short", day: "numeric", month: "short" });

/** A day in a column header, e.g. `Mon 5 Oct` (in Dutch `ma 5 okt`). */
export const formatDay = (day: Temporal.PlainDate) => shortDay(day);

const weekDay = dateFormatter({ weekday: "short", day: "numeric" });

/** A day in the week board's narrow column, e.g. `Mon 5`: the week above it names the month. */
export const formatWeekDay = (day: Temporal.PlainDate) => weekDay(day);

/** The week starting at `start`, e.g. `5–11 Oct 2026`. */
export const formatWeek = (start: Temporal.PlainDate) =>
	formatDate.range(start, start.add({ days: 6 }));

/** An engineer's row on the board, or the unassigned orders' row. */
export type RowId = number | "unassigned";

/** A row's heading on the board, and whether orders can be dropped on it. */
export interface BoardRow {
	id: RowId;
	name: string;
	detail: string;
	droppable: boolean;
}

/** Identifies a cell of the board: a row on a day. */
export const cellKey = (row: RowId, day: Temporal.PlainDate) => `${row}/${day.toString()}`;

export function visits(orders: ScheduleOrder[]) {
	return orders.filter((job) => engineerWorkStatuses.some((status) => status === job.status));
}
interface Placed {
	id?: number;
	engineerId: number | null;
	scheduledFor: Temporal.Instant | null;
	scheduledUntil?: Temporal.Instant | null;
	/** Who works on it, and on which of its days. */
	crew: readonly CrewMember[];
}

/** The days of the board an order takes: a job of several is on each of them. */
export const takes = (order: Placed, day: Temporal.PlainDate) => {
	const span = memberSpan(order);
	return !!span && inSpan(span, day);
};

/** Who works on an order on `day`, by name; that nobody leads it yet, if so. */
export const namesOn = (order: Placed, day: Temporal.PlainDate, names: Map<number, string>) => [
	...(order.engineerId === null ? [m.common_unassigned()] : []),
	...crewOn(order, order.crew, day).map((member) => names.get(member.id) ?? ""),
];

/**
 * Orders by the cell they're in on the days `shown`, each cell sorted by time. Orders without a date
 * are left out, and orders of an engineer who isn't on the board (`rows`) count as unassigned. An
 * order is in its colleagues' cells as well, and one of several days in each day's that they work on
 * it.
 */
export function groupByCell<T extends Placed>(
	orders: T[],
	rows: RowId[],
	shown: DaySpan,
	stops: Schedule["stops"] = [],
) {
	const known = new Set(rows);
	const cells = new Map<string, T[]>();
	for (const order of orders) {
		const nobody: CrewMember[] = order.engineerId === null ? [{ id: 0, days: null }] : [];
		for (const member of [...nobody, ...order.crew]) {
			const lead = member.id === (order.engineerId ?? 0);
			if (!lead && !known.has(member.id)) continue;
			const row: RowId = known.has(member.id) ? member.id : "unassigned";
			const span = memberSpan(order, member);
			for (const day of span ? daysOf(span, shown) : []) {
				const key = cellKey(row, day);
				cells.set(key, [...(cells.get(key) ?? []), order]);
			}
		}
	}
	const ranks = new Map(
		stops.map((stop) => [cellKey(stop.engineerId, stop.day) + "/" + stop.orderId, stop.position]),
	);
	for (const [key, cell] of cells) {
		const rank = (job: T) => ranks.get(key + "/" + job.id) ?? Number.MAX_SAFE_INTEGER;
		cell.sort(
			(a, b) =>
				rank(a) - rank(b) ||
				Temporal.Instant.compare(a.scheduledFor!, b.scheduledFor!) ||
				(a.id ?? 0) - (b.id ?? 0),
		);
	}
	return cells;
}

/**
 * The engineers that get a row on the board showing `days`: the active ones, and inactive ones who
 * still have orders on those days (so those don't go missing), in the given order.
 */
export const boardEngineers = <E extends { id: number; active: boolean }>(
	engineers: E[],
	orders: Placed[],
	days: Temporal.PlainDate[],
) => {
	const there = days.flatMap((day) => orders.flatMap((order) => crewOn(order, order.crew, day)));
	const busy = new Set(there.map((member) => member.id));
	return engineers.filter((engineer) => engineer.active || busy.has(engineer.id));
};

/** How booked a cell is, for its load indicator. */
export type Load = "none" | "normal" | "full" | "over";

export function load(count: number, capacity = DAILY_CAPACITY): Load {
	if (count === 0) return "none";
	if (count < capacity) return "normal";
	return count === capacity ? "full" : "over";
}

const priorityRank = (priority: OrderPriority) => orderPriorities.indexOf(priority);

/** Backlog order: most urgent first, then the longest waiting. */
export const byPriorityThenAge = (
	a: { priority: OrderPriority; createdAt: Temporal.Instant },
	b: { priority: OrderPriority; createdAt: Temporal.Instant },
) =>
	priorityRank(b.priority) - priorityRank(a.priority) ||
	Temporal.Instant.compare(a.createdAt, b.createdAt);

interface Movable extends Placed {
	id: number;
	status: OrderStatus;
}

/** An order's crew once `engineerId` leads it: the others stay, whoever led it doesn't. */
const ledBy = ({ crew, engineerId: was }: Placed, engineerId: number | null): CrewMember[] => [
	...(engineerId === null
		? []
		: [crew.find((member) => member.id === engineerId) ?? { id: engineerId, days: null }]),
	...crew.filter((member) => member.id !== was && member.id !== engineerId),
];

/** An order as it is once it's planned for `engineerId` from `scheduledFor`. */
export const movedOrder = <O extends Movable>(
	order: O,
	{ engineerId, scheduledFor }: { engineerId: number | null; scheduledFor: Temporal.Instant },
) => ({
	...order,
	engineerId,
	...movedWindow(order, scheduledFor),
	crew: ledBy(order, engineerId),
	status: plannedStatus(order.status, engineerId),
});

/** The days its engineer works on an order. */
export const leadSpan = (order: Placed) =>
	memberSpan(
		order,
		order.crew.find((member) => member.id === order.engineerId),
	);

/**
 * The board's data after an order moved to `engineerId` at `scheduledFor`, for showing a move
 * before the server confirms it: the order leaves the backlog, and stays on the board only if it's
 * still in the week starting at `start`.
 */
export function applyMove<
	O extends Movable,
	S extends { start: Temporal.PlainDate; orders: O[]; backlog: O[] },
>(schedule: S, move: { id: number; engineerId: number | null; scheduledFor: Temporal.Instant }): S {
	const order =
		schedule.orders.find((o) => o.id === move.id) ?? schedule.backlog.find((o) => o.id === move.id);
	if (!order) return schedule;
	const moved = movedOrder(order, move);
	const inWeek = weekDays(schedule.start).some((day) => takes(moved, day));
	return {
		...schedule,
		orders: [...schedule.orders.filter((o) => o.id !== move.id), ...(inWeek ? [moved] : [])],
		backlog: schedule.backlog.filter((o) => o.id !== move.id),
	};
}

export { absentOn } from "#lib/engineers/index.ts";
