import { and, asc, desc, eq, getTableColumns, gte, isNull, lt, lte, or, sql } from "drizzle-orm";

import { currentDay, mondayOf, dayOf, getTimeZone, startOfDay } from "#lib/dates.ts";
import { absentOn } from "#lib/engineers/index.ts";
import { formatMinutes } from "#lib/i18n/index.ts";
import { payableMinutes } from "#lib/orders/index.ts";
import { visible, visibleOrNone } from "#lib/server/access/index.ts";
import { viewerAs, type Viewer } from "#lib/server/access/viewer.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { engineersOwn, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { depot, engineer, order, orderTime, orderTimeReturn } from "#lib/server/db/schema.ts";

import { dailyMinutes, defaults, leaveDays } from "../leave.ts";
import { compare, absence, covers } from "../model.ts";
import { returnLink } from "./journeys.ts";
import {
	workforceAbsence as away,
	workforceContract as contract,
	workforceTime as time,
	workforceJourney as journey,
	workforceOption as option,
} from "./schema.ts";

/**
 * Who is away in the range, and why where the viewer may read that. Where they may not, it is one
 * answer per engineer and day: neither the kind nor when it began or ends can be told from it.
 */
export async function planning({
	tx,
	start,
	end,
}: {
	tx?: Transaction;
	start: Temporal.PlainDate;
	end: Temporal.PlainDate;
}) {
	const rows = await (tx ?? db)
		.select({
			engineerId: away.engineerId,
			start: away.start,
			end: away.end,
			typeId: away.typeId,
			minutes: away.minutes,
			readable: sql`${await visibleOrNone("workforce_absence")}`.mapWith(Boolean),
		})
		.from(away)
		.where(
			and(
				inTenant(away),
				eq(away.state, "approved"),
				lte(away.start, end),
				or(isNull(away.end), gte(away.end, start)),
			),
		);
	const current = rows
		.map((row) => absence(row))
		.filter((row) => !row.lastDay || compare(row.lastDay, start) >= 0);
	const [known, withheld] = [
		current.filter((row) => row.readable),
		current.filter((row) => !row.readable),
	];
	const range = Array.from({ length: start.until(end).days + 1 }, (_, i) => start.add({ days: i }));
	return [
		...known.map((row) => ({
			engineerId: row.engineerId,
			start: row.start,
			end: row.lastDay,
			label:
				row.kind === "sickness"
					? m.workforce_sick()
					: row.minutes && row.start.equals(row.lastDay)
						? m.workforce_partial({ time: formatMinutes(row.minutes) })
						: m.workforce_leave(),
		})),
		...range.flatMap((day) =>
			[...new Set(withheld.filter((row) => covers(row, day)).map((row) => row.engineerId))].map(
				(engineerId) => ({ engineerId, start: day, end: day, label: null }),
			),
		),
	];
}
const options = (tx?: Transaction) =>
	(tx ?? db)
		.select({ ...getTableColumns(option), version: editVersion("workforce_option", option.id) })
		.from(option)
		.where(inTenant(option))
		.orderBy(asc(option.name));
type SheetViewer = Extract<Viewer, { audience: "office" | "engineer" }>;
async function roster(viewer: SheetViewer, year: number, tx?: Transaction) {
	const [workers, terms] = await Promise.all([
		(tx ?? db)
			.select({ id: engineer.id, name: engineer.name, active: engineer.active })
			.from(engineer)
			.where(and(inTenant(engineer), await visibleOrNone("engineer", "read", viewer)))
			.orderBy(asc(engineer.name)),
		(tx ?? db)
			.select({
				...getTableColumns(contract),
				version: editVersion("workforce_contract", contract.id),
			})
			.from(contract)
			.where(and(inTenant(contract), await visibleOrNone("workforce_contract", "read", viewer))),
	]);
	const byWorker = Map.groupBy(terms, (row) => row.engineerId);
	return workers.map((worker) => {
		const years = new Map(byWorker.get(worker.id)?.map((term) => [term.year, term]));
		const { weekly, allowance } = years.get(year) ?? defaults;
		return {
			worker: { ...worker, weekly, allowance, version: years.get(year)?.version ?? 0 },
			weeklyIn: (y: number) => years.get(y)?.weekly ?? defaults.weekly,
		};
	});
}
export async function settings(year: number) {
	const workers = await roster(await viewerAs("office"), year);
	return { options: await options(), workers: workers.map(({ worker }) => worker) };
}

export function week(day: Temporal.PlainDate) {
	const start = mondayOf(day);
	return { start, end: start.add({ days: 6 }), year: day.year, kind: "week" as const };
}
export function month(day: Temporal.PlainDate) {
	return {
		start: day.with({ day: 1 }),
		end: day.with({ day: day.daysInMonth }),
		year: day.year,
		kind: "month" as const,
	};
}
export async function sheet(
	viewer: SheetViewer,
	{ start, end, year, kind }: ReturnType<typeof week | typeof month>,
	tx?: Transaction,
) {
	const first = start.with({ year, month: 1, day: 1 }),
		last = first.with({ month: 12, day: 31 });
	// Historical visits remain the worker's. Only a currently readable order contributes a number.
	const orders = await visibleOrNone("order", "read", viewer);
	// A planner sees that someone is away, not why, nor what it does to their balance or total.
	const details = !!(await visible("workforce_absence", "read", viewer));
	const planned = details ? [] : await planning({ start, end, tx });
	// Correcting the visit day also moves the same worker's leg. A removed or reassigned
	// visit cannot move the original worker's confirmed travel to somebody else's sheet.
	// Read the preceding day for overnight overlaps, even across a week or month boundary.
	const previous = start.subtract({ days: 1 });
	const journeyDay = sql<string>`coalesce(${orderTime.day},${journey.day})`;
	const [workers, choices, visits, journeys, other, records] = await Promise.all([
		roster(viewer, year, tx),
		options(tx),
		(tx ?? db)
			.select({
				entry: orderTime,
				entryVersion: editVersion("order_time", orderTime.id),
				declared: orderTimeReturn.entryId,
				depot: depot.name,
				number: sql<string | null>`case when ${orders} then ${order.number} end`,
			})
			.from(orderTime)
			.innerJoin(...tenantJoin(order, orderTime.orderId))
			.leftJoin(orderTimeReturn, returnLink)
			.leftJoin(...tenantJoin(depot, orderTimeReturn.depotId))
			.where(
				and(
					inTenant(orderTime),
					viewer.audience === "engineer" ? await engineersOwn(orderTime.engineerId) : undefined,
					gte(orderTime.day, previous),
					lte(orderTime.day, end),
				),
			)
			.orderBy(asc(orderTime.workStart)),
		(tx ?? db)
			.select({
				id: journey.id,
				version: editVersion("workforce_journey", journey.id),
				engineerId: journey.engineerId,
				entryId: journey.entryId,
				day: journeyDay.mapWith(journey.day),
				leg: journey.leg,
				minutes: journey.minutes,
				distance: journey.distance,
				startedAt: journey.startedAt,
				endedAt: journey.endedAt,
				source: journey.source,
				companyMinutes: journey.companyMinutes,
				companyDistance: journey.companyDistance,
			})
			.from(journey)
			.leftJoin(
				orderTime,
				and(
					tenantJoin(orderTime, journey.entryId)[1],
					eq(orderTime.engineerId, journey.engineerId),
				),
			)
			.where(
				and(
					inTenant(journey),
					await visibleOrNone("workforce_journey", "read", viewer),
					or(
						and(gte(journeyDay, previous.toString()), lte(journeyDay, end.toString())),
						// A corrected visit day moves the total, but a recorded interval may still occupy the old day.
						and(
							gte(journey.startedAt, startOfDay(previous)),
							lt(journey.startedAt, startOfDay(end.add({ days: 1 }))),
						),
					),
				),
			),
		(tx ?? db)
			.select({ ...getTableColumns(time), version: editVersion("workforce_time", time.id) })
			.from(time)
			.where(
				and(
					inTenant(time),
					await visibleOrNone("workforce_time", "read", viewer),
					gte(time.day, previous),
					lte(time.day, end),
				),
			)
			.orderBy(asc(time.start)),
		(tx ?? db)
			.select({
				row: away,
				version: editVersion("workforce_absence", away.id),
				name: engineer.name,
				type: option.name,
			})
			.from(away)
			.innerJoin(...tenantJoin(engineer, away.engineerId))
			.leftJoin(...tenantJoin(option, away.typeId))
			.where(
				and(
					inTenant(away),
					await visibleOrNone("workforce_absence", "read", viewer),
					or(
						eq(away.state, "pending"),
						isNull(away.end),
						and(
							lte(away.start, compare(end, last) > 0 ? end : last),
							gte(away.end, compare(start, first) < 0 ? start : first),
						),
					),
				),
			)
			.orderBy(desc(away.id)),
	]);
	const today = currentDay();
	const absences = records.map(({ row, version, ...labels }) => ({
		...labels,
		row: absence({ ...row, version }),
	}));
	const approvedByWorker = Map.groupBy(
		absences.map((a) => a.row).filter((row) => row.state === "approved"),
		(row) => row.engineerId,
	);
	const visitsByWorker = Map.groupBy(visits, (visit) => visit.entry.engineerId);
	const journeysByWorker = Map.groupBy(journeys, (row) => row.engineerId);
	const otherByWorker = Map.groupBy(other, (entry) => entry.engineerId);
	const team = workers.map(({ weeklyIn, worker }) => {
		const approved = approvedByWorker.get(worker.id) ?? [];
		const leave = new Map<string, number>();
		let used = 0;
		for (const row of approved) {
			if (row.kind !== "leave") continue;
			for (const { day, minutes } of leaveDays(row, weeklyIn)) {
				const credit = row.paid ? minutes : 0;
				leave.set(day.toString(), credit);
				if (day.year === year) used += credit;
			}
		}
		const overnight = new Map<string, Temporal.Instant>();
		const carried = (end: Temporal.Instant) => {
			const key = dayOf(end).toString();
			const last = overnight.get(key);
			if (!last || Temporal.Instant.compare(last, end) < 0) overnight.set(key, end);
		};
		const crossing = (day: Temporal.PlainDate, start: string | null, end: string | null) => {
			if (start && end && end < start)
				carried(
					day
						.add({ days: 1 })
						.toZonedDateTime({ timeZone: getTimeZone(), plainTime: end })
						.toInstant(),
				);
		};
		for (const { entry } of visitsByWorker.get(worker.id) ?? [])
			crossing(entry.day, entry.workStart, entry.workEnd);
		for (const entry of otherByWorker.get(worker.id) ?? [])
			crossing(entry.day, entry.start, entry.end);
		const moved = new Map<string, { from: Temporal.Instant; to: Temporal.Instant }[]>();
		for (const leg of journeysByWorker.get(worker.id) ?? []) {
			const { startedAt: from, endedAt: to } = leg;
			if (!from || !to) continue;
			const fromDay = dayOf(from);
			const toDay = dayOf(to);
			if (!fromDay.equals(leg.day)) {
				const key = fromDay.toString();
				const intervals = moved.get(key) ?? [];
				intervals.push({ from, to });
				moved.set(key, intervals);
			}
			if (!fromDay.equals(toDay) && !leg.day.equals(toDay)) carried(to);
		}
		const days = Array.from({ length: start.until(end).days + 1 }, (_, i) => {
			const date = start.add({ days: i });
			const contracted = date.dayOfWeek > 5 ? 0 : dailyMinutes(weeklyIn(date.year));
			const actuals = (journeysByWorker.get(worker.id) ?? []).filter((row) => row.day.equals(date));
			const orders = (visitsByWorker.get(worker.id) ?? [])
				.filter(({ entry }) => entry.day.equals(date))
				.map(({ entry, number, entryVersion, declared, depot }) => {
					const legs = (["outbound", "back"] as const).map((leg) => {
						const actual =
							actuals.find((row) => row.entryId === entry.id && row.leg === leg) ?? null;
						const back = leg === "back";
						const statedMinutes = back
							? entry.travelBackMinutes
							: (actual?.companyMinutes ?? entry.travelToMinutes);
						const statedDistance = back
							? entry.distanceBack
							: (actual?.companyDistance ?? entry.distanceTo);
						return {
							entryId: entry.id,
							entryVersion,
							leg,
							actual,
							declared: back && !!declared,
							depot: back && number ? depot : null,
							statedMinutes,
							statedDistance,
							minutes: actual?.minutes ?? statedMinutes,
							distance: actual?.distance ?? statedDistance,
						};
					});
					return {
						id: entry.id,
						number,
						legs,
						workStart: entry.workStart,
						workEnd: entry.workEnd,
						breakMinutes: entry.breakMinutes,
						extraMinutes: entry.extraMinutes,
						correctionMinutes: entry.correctionMinutes,
						minutes: payableMinutes(entry),
						travel: legs[0].minutes + legs[1].minutes,
						distance: legs[0].distance + legs[1].distance,
					};
				});
			// A removed or reassigned entry no longer supplies an estimate. Keep confirmed measures alone.
			const standalone = actuals
				.filter(
					(a) =>
						!orders.some((o) => o.id === a.entryId) &&
						((a.minutes ?? a.companyMinutes) || (a.distance ?? a.companyDistance)),
				)
				.map(({ entryId: _entryId, ...a }) => ({
					...a,
					travel: a.minutes ?? a.companyMinutes ?? 0,
					distance: a.distance ?? a.companyDistance ?? 0,
				}));
			const entries = (otherByWorker.get(worker.id) ?? []).filter((entry) =>
				entry.day.equals(date),
			);
			const items = [...orders, ...entries];
			const work = items.reduce((n, e) => n + e.minutes, 0);
			const travel = [...items, ...standalone].reduce((n, e) => n + e.travel, 0);
			const distance = [...items, ...standalone].reduce((n, e) => n + e.distance, 0);
			const sick =
				compare(date, today) <= 0 && approved.some((a) => a.kind === "sickness" && covers(a, date));
			const absence = leave.get(date.toString()) ?? (sick ? contracted : 0);
			return {
				date,
				carryEnd: overnight.get(date.toString()) ?? null,
				moved: moved.get(date.toString()) ?? [],
				contracted,
				orders,
				standalone,
				entries,
				work,
				travel,
				distance,
				absence,
				/** Away, for a viewer who may not read the absence itself. */
				away: absentOn(planned, date).some((a) => a.engineerId === worker.id),
				total: work + travel + absence,
			};
		});
		const total = days.reduce((n, d) => n + d.total, 0);
		const target = days.reduce((n, d) => n + d.contracted, 0);
		return {
			...worker,
			weekly: kind === "month" ? worker.weekly : target,
			target,
			days,
			used,
			total,
			difference: total - target,
		};
	});
	return { team, start, year, options: choices, absences, details };
}
