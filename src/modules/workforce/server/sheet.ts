import { currentDay, dayOf } from "#lib/dates.ts";
import { absentOn } from "#lib/engineers/index.ts";
import { payableMinutes } from "#lib/orders/index.ts";
import { visible } from "#lib/server/access/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";

import { dailyMinutes, leaveDays } from "../leave.ts";
import { compare, covers, interval } from "../model.ts";
import { options, type Period, planning, roster, type SheetViewer } from "./read.ts";
import { type SheetRows, sheetRows } from "./sheet-rows.ts";

type Visit = SheetRows["visits"][number];
type Journey = SheetRows["journeys"][number];
type Entry = SheetRows["entries"][number];
type Absence = SheetRows["absences"][number]["row"];

/** The minutes credited for each day of leave, and those used of the year's allowance. */
function leaveCredit(approved: Absence[], weeklyIn: (year: number) => number, year: number) {
	const credits = new Map<string, number>();
	let used = 0;
	for (const row of approved) {
		if (row.kind !== "leave") continue;
		for (const { day, minutes } of leaveDays(row, weeklyIn)) {
			const credit = row.paid ? minutes : 0;
			credits.set(day.toString(), credit);
			if (day.year === year) used += credit;
		}
	}
	return { credits, used };
}

/** What other days' records occupy of a day: until when the night before ran on, and the
 * journeys recorded on it whose visit has since moved to another day. */
function carriedOver(visits: Visit[], entries: Entry[], journeys: Journey[]) {
	const ends = new Map<string, Temporal.Instant>();
	const moved = new Map<string, { from: Temporal.Instant; to: Temporal.Instant }[]>();
	const carry = (end: Temporal.Instant) => {
		const key = dayOf(end).toString();
		const last = ends.get(key);
		if (!last || Temporal.Instant.compare(last, end) < 0) ends.set(key, end);
	};
	const worked = [
		...visits.map(({ entry }) => interval(entry.day, entry.workStart, entry.workEnd)),
		...entries.map((entry) => interval(entry.day, entry.start, entry.end)),
	];
	for (const time of worked) if (time && !dayOf(time.from).equals(dayOf(time.to))) carry(time.to);
	for (const { day, startedAt: from, endedAt: to } of journeys) {
		if (!from || !to) continue;
		const fromDay = dayOf(from);
		const toDay = dayOf(to);
		if (!fromDay.equals(day)) {
			const key = fromDay.toString();
			moved.set(key, [...(moved.get(key) ?? []), { from, to }]);
		}
		if (!fromDay.equals(toDay) && !day.equals(toDay)) carry(to);
	}
	return { ends, moved };
}

/** One way of a visit's travel: the engineer's own record, or else what the visit states. */
function legOf(
	{ entry, number, entryVersion, declared, depot }: Visit,
	leg: Journey["leg"],
	journeys: Journey[],
) {
	const actual = journeys.find((row) => row.entryId === entry.id && row.leg === leg) ?? null;
	const back = leg === "back";
	const statedMinutes = back
		? entry.travelBackMinutes
		: (actual?.companyMinutes ?? entry.travelToMinutes);
	const statedDistance = back ? entry.distanceBack : (actual?.companyDistance ?? entry.distanceTo);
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
}

function visitHours(visit: Visit, journeys: Journey[]) {
	const { entry, number } = visit;
	const legs = [legOf(visit, "outbound", journeys), legOf(visit, "back", journeys)];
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
}

/** A removed or reassigned entry no longer supplies an estimate. Keep confirmed measures alone. */
const withoutVisit = (journeys: Journey[], visits: { id: number }[]) =>
	journeys
		.filter(
			(row) =>
				!visits.some((visit) => visit.id === row.entryId) &&
				((row.minutes ?? row.companyMinutes) || (row.distance ?? row.companyDistance)),
		)
		.map(({ entryId: _entryId, ...row }) => ({
			...row,
			travel: row.minutes ?? row.companyMinutes ?? 0,
			distance: row.distance ?? row.companyDistance ?? 0,
		}));

/** The hours of everyone the viewer may see, a day at a time, over a week or a month. */
export async function sheet(viewer: SheetViewer, period: Period, tx?: Transaction) {
	const { start, end, year, kind } = period;
	// A planner sees that someone is away, not why, nor what it does to their balance or total.
	const details = !!(await visible("workforce_absence", "read", viewer));
	const planned = details ? [] : await planning({ start, end, tx });
	const [workers, choices, { visits, journeys, entries, absences }] = await Promise.all([
		roster(viewer, year, tx),
		options(tx),
		sheetRows(viewer, period, tx),
	]);
	const today = currentDay();
	const approvedByWorker = Map.groupBy(
		absences.map((a) => a.row).filter((row) => row.state === "approved"),
		(row) => row.engineerId,
	);
	const visitsByWorker = Map.groupBy(visits, (visit) => visit.entry.engineerId);
	const journeysByWorker = Map.groupBy(journeys, (row) => row.engineerId);
	const entriesByWorker = Map.groupBy(entries, (entry) => entry.engineerId);
	const team = workers.map(({ weeklyIn, worker }) => {
		const approved = approvedByWorker.get(worker.id) ?? [];
		const ownVisits = visitsByWorker.get(worker.id) ?? [];
		const ownJourneys = journeysByWorker.get(worker.id) ?? [];
		const ownEntries = entriesByWorker.get(worker.id) ?? [];
		const { credits, used } = leaveCredit(approved, weeklyIn, year);
		const { ends, moved } = carriedOver(ownVisits, ownEntries, ownJourneys);
		const days = Array.from({ length: start.until(end).days + 1 }, (_, i) => {
			const date = start.add({ days: i });
			const key = date.toString();
			const contracted = date.dayOfWeek > 5 ? 0 : dailyMinutes(weeklyIn(date.year));
			const actuals = ownJourneys.filter((row) => row.day.equals(date));
			const orders = ownVisits
				.filter(({ entry }) => entry.day.equals(date))
				.map((visit) => visitHours(visit, actuals));
			const standalone = withoutVisit(actuals, orders);
			const entries = ownEntries.filter((entry) => entry.day.equals(date));
			const items = [...orders, ...entries];
			const work = items.reduce((n, e) => n + e.minutes, 0);
			const travel = [...items, ...standalone].reduce((n, e) => n + e.travel, 0);
			const distance = [...items, ...standalone].reduce((n, e) => n + e.distance, 0);
			const sick =
				compare(date, today) <= 0 && approved.some((a) => a.kind === "sickness" && covers(a, date));
			const absence = credits.get(key) ?? (sick ? contracted : 0);
			return {
				date,
				carryEnd: ends.get(key) ?? null,
				moved: moved.get(key) ?? [],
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
