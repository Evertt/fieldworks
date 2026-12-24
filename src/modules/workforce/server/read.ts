import { and, asc, desc, eq, gte, isNull, lte, or, sql } from "drizzle-orm";

import { currentDay, mondayOf } from "#lib/dates.ts";
import { formatMinutes } from "#lib/i18n/index.ts";
import { payableMinutes } from "#lib/orders/index.ts";
import {
	engineerOrders,
	engineerSelf,
	engineersOwn,
	inTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { engineer, order, orderTime } from "#lib/server/db/schema.ts";

import { compare, lastAwayDay, covers, defaults, weekdays } from "../model.ts";
import {
	workforceAbsence as away,
	workforceContract as contract,
	workforceTime as time,
	workforceOption as option,
} from "./schema.ts";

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
	return rows
		.map((row) => ({ ...row, end: lastAwayDay(row) }))
		.filter((row) => !row.end || compare(row.end, start) >= 0)
		.map((row) => ({
			engineerId: row.engineerId,
			start: row.start,
			end: row.end,
			label:
				row.typeId === null
					? m.workforce_sick()
					: row.minutes
						? m.workforce_partial({ time: formatMinutes(row.minutes) })
						: m.workforce_leave(),
		}));
}
const options = () => db.select().from(option).where(inTenant(option)).orderBy(asc(option.name));
async function roster(year: number, own: boolean) {
	const workers = await db
		.select({
			id: engineer.id,
			name: engineer.name,
			active: engineer.active,
			weekly: contract.weekly,
			allowance: contract.allowance,
		})
		.from(engineer)
		.leftJoin(
			contract,
			and(inTenant(contract), eq(contract.engineerId, engineer.id), eq(contract.year, year)),
		)
		.where(own ? await engineerSelf() : inTenant(engineer))
		.orderBy(asc(engineer.name));
	return workers.map((row) => ({
		...row,
		weekly: row.weekly ?? defaults.weekly,
		allowance: row.allowance ?? defaults.allowance,
	}));
}
export async function settings(year: number) {
	return { options: await options(), workers: await roster(year, false) };
}

/** Keep a former colleague's minutes on their sheet without disclosing the order after revocation. */
export async function sheet(day: Temporal.PlainDate, own: boolean, monthly = false) {
	const start = monthly ? day.with({ day: 1 }) : mondayOf(day),
		end = monthly ? start.with({ day: start.daysInMonth }) : start.add({ days: 6 }),
		year = day.year;
	const first = day.with({ month: 1, day: 1 }),
		last = day.with({ month: 12, day: 31 });
	const [workers, choices, visits, other, absences] = await Promise.all([
		roster(year, own),
		options(),
		db
			.select({
				entry: orderTime,
				number: own
					? sql<string | null>`case when ${await engineerOrders()} then ${order.number} end`
					: order.number,
			})
			.from(orderTime)
			.innerJoin(...tenantJoin(order, orderTime.orderId))
			.where(
				and(
					inTenant(orderTime),
					own ? await engineersOwn(orderTime.engineerId) : undefined,
					gte(orderTime.day, start),
					lte(orderTime.day, end),
				),
			)
			.orderBy(asc(orderTime.workStart)),
		db
			.select()
			.from(time)
			.where(
				and(
					inTenant(time),
					own ? await engineersOwn(time.engineerId) : undefined,
					gte(time.day, start),
					lte(time.day, end),
				),
			)
			.orderBy(asc(time.start)),
		db
			.select({ row: away, name: engineer.name, type: option.name })
			.from(away)
			.innerJoin(...tenantJoin(engineer, away.engineerId))
			.leftJoin(...tenantJoin(option, away.typeId))
			.where(
				and(
					inTenant(away),
					own ? await engineersOwn(away.engineerId) : undefined,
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
	// A week either side of New Year can straddle two different contracts.
	const adjacent =
		start.year === end.year ? [] : await roster(start.year === year ? end.year : start.year, own);
	const next = new Map(adjacent.map((worker) => [worker.id, worker.weekly]));
	const visitsByWorker = Map.groupBy(visits, (visit) => visit.entry.engineerId);
	const otherByWorker = Map.groupBy(other, (entry) => entry.engineerId);
	const team = workers.map((worker) => {
		const approved = absences
			.map((a) => a.row)
			.filter((row) => row.engineerId === worker.id && row.state === "approved");
		const daily = Math.round(worker.weekly / 5);
		let used = 0;
		for (const row of approved) {
			if (
				!row.typeId ||
				!row.paid ||
				!row.end ||
				compare(row.end, first) < 0 ||
				compare(row.start, last) > 0
			)
				continue;
			used +=
				row.minutes ??
				daily *
					weekdays(
						compare(row.start, first) < 0 ? first : row.start,
						compare(row.end, last) > 0 ? last : row.end,
					);
		}
		const days = Array.from({ length: start.until(end).days + 1 }, (_, i) => {
			const date = start.add({ days: i });
			const contracted =
				date.dayOfWeek > 5
					? 0
					: date.year === year
						? daily
						: Math.round((next.get(worker.id) ?? defaults.weekly) / 5);
			const orders = (visitsByWorker.get(worker.id) ?? [])
				.filter(({ entry }) => entry.day.equals(date))
				.map(({ entry, number }) => ({
					id: entry.id,
					number,
					minutes: payableMinutes(entry),
					travel: entry.travelToMinutes + entry.travelBackMinutes,
					distance: entry.distanceTo + entry.distanceBack,
				}));
			const entries = (otherByWorker.get(worker.id) ?? []).filter((entry) =>
				entry.day.equals(date),
			);
			const items = [...orders, ...entries];
			const work = items.reduce((n, e) => n + e.minutes, 0);
			const travel = items.reduce((n, e) => n + e.travel, 0);
			const distance = items.reduce((n, e) => n + e.distance, 0);
			const leave = approved.find((a) => a.typeId && covers(a, date));
			const sick = approved.some((a) => !a.typeId && covers(a, date)) && compare(date, today) <= 0;
			const absence = leave
				? leave.paid && contracted
					? (leave.minutes ?? contracted)
					: 0
				: sick
					? contracted
					: 0;
			return {
				date,
				contracted,
				orders,
				entries,
				work,
				travel,
				distance,
				absence,
				total: work + travel + absence,
			};
		});
		const total = days.reduce((n, d) => n + d.total, 0);
		const target = days.reduce((n, d) => n + d.contracted, 0);
		return {
			...worker,
			weekly: monthly ? worker.weekly : target,
			target,
			days,
			used,
			total,
			difference: total - target,
		};
	});
	return { team, start, year, options: choices, absences };
}
