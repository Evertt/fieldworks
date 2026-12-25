import { Temporal } from "temporal-polyfill";

import { dailyMinutes, defaults, workingDays } from "../../src/modules/workforce/leave.ts";
import type { Worker } from "./people.ts";
import type { Plan } from "./plan.ts";
import {
	clock,
	day,
	elapsed,
	flag,
	instant,
	lookup,
	minutes,
	scaled,
	travel,
	type Row,
} from "./source.ts";

export function activity(row: Row, worker?: Worker) {
	const span = elapsed(row.work_start, row.work_end);
	const work = row.actual_work_duration
		? minutes(row.actual_work_duration)
		: row.actual_work
			? travel(row.actual_work)
			: row.work_duration
				? minutes(row.work_duration)
				: span;
	const extra = minutes(row.extra_work_duration || row.extra_work);
	const unforeseen = minutes(row.unforeseen_work_duration);
	const correction = minutes(row.work_correction);
	if (Math.min(work, extra, unforeseen, work + extra + unforeseen + correction) < 0)
		throw Error("negative work");
	const split = row.travel_to || row.travel_back;
	return {
		engineer_id: worker?.id ?? null,
		worker_name: worker?.name || row.username || "My24",
		day: day(row.activity_date),
		work_start: clock(row.work_start),
		work_end: clock(row.work_end),
		work_minutes: work,
		break_minutes: Math.max(0, span - work),
		travel_to_minutes: split ? travel(row.travel_to) : minutes(row.travel_duration),
		travel_back_minutes: travel(row.travel_back),
		distance_to: scaled(row.distance_to),
		distance_back: scaled(row.distance_back),
		extra_minutes: extra + unforeseen,
		extra_unforeseen: Number(unforeseen !== 0),
		extra_description:
			[row.extra_work_description, row.unforeseen_work_description].filter(Boolean).join("\n") ||
			null,
		correction_minutes: correction,
		created_at: instant(row.created),
	};
}

export function workforce(p: Plan, workers: Map<string, Worker>) {
	const paid = new Map(
		p.source.data.workforce_leavetype.map((r) => [r.id, flag(r.counts_as_leave)]),
	);
	const options = new Map<string, number>();
	const former = new Map<string, number>();
	/** Hours outlive the account they were written on, with only its name. */
	function worker(r: Row) {
		if (r.user_id) return lookup(workers, r.user_id, "workforce user").id;
		const name = r.username?.trim() || "Former colleague";
		let id = former.get(name);
		if (id === undefined) {
			id = p.id("engineer", "former:" + name, {
				name,
				email: "my24-hours-" + r.id + "@invalid.example",
				phone: "",
				region: "",
				specialty: "mechanical",
				hourly_rate: 0,
				active: 0,
				hired_at: day(r.start_date),
			});
			former.set(name, id);
			p.review.push("hours of a deleted account kept on an inactive worker (" + r.id + ")");
		}
		return id;
	}
	for (const table of ["workforce_project", "workforce_leavetype"] as const)
		p.each(table, (r) => {
			const key = table + ":" + r.id;
			options.set(
				key,
				p.id("workforce_option", key, {
					name: r.name,
					leave: Number(table === "workforce_leavetype"),
					paid: flag(r.counts_as_leave),
					approval: Number(table === "workforce_leavetype"),
				}),
			);
		});
	p.each("workforce_userworkhours", (r) => {
		const correction = minutes(r.work_correction);
		const worked = elapsed(r.work_start, r.work_end) + correction;
		if (worked < 0) throw Error("negative hours");
		p.put("workforce_time", r.id, {
			engineer_id: worker(r),
			project_id: r.project_id
				? lookup(options, "workforce_project:" + r.project_id, "project")
				: null,
			day: day(r.start_date),
			start: clock(r.work_start),
			end: clock(r.work_end),
			minutes: worked,
			correction_minutes: r.work_start ? correction : 0,
			travel: travel(r.travel_to) + travel(r.travel_back),
			distance: scaled(r.distance_to) + scaled(r.distance_back),
			description: r.description || null,
		});
	});
	const source: Record<string, number> = {};
	for (const table of ["workforce_userleavehours", "workforce_usersickleave"] as const)
		p.each(table, (r) => {
			const illness = table === "workforce_usersickleave";
			const start = day(r.start_date);
			const end = r.end_date ? day(r.end_date) : null;
			const key = table + ":" + r.id;
			const engineer_id = worker(r);
			const state = flag(r.is_rejected)
				? "rejected"
				: flag(illness ? r.created_is_confirmed : r.is_accepted)
					? "approved"
					: "pending";
			const common = { engineer_id, state, reason: r.description || null };
			if (illness || flag(r.is_sick)) {
				if (end && end < start) throw Error("invalid sickness range");
				p.put("workforce_absence", key, {
					...common,
					type_id: null,
					start,
					end,
					minutes: null,
					paid: 0,
				});
				return;
			}
			const type_id = lookup(options, "workforce_leavetype:" + r.leave_type_id, "leave type");
			const counts = lookup(paid, r.leave_type_id, "leave type");
			const fields = { ...common, type_id, paid: counts };
			const weekly = workers.get(r.user_id)?.weekly ?? defaults.weekly;
			const days = allocateLeave(
				r,
				(year) => (year === p.source.manifest.year ? weekly : defaults.weekly),
				(note) => p.review.push("leave " + r.id + " " + note),
			);
			for (const entry of days) {
				const group = [engineer_id, entry.day.year, state, counts].join("/");
				source[group] = (source[group] ?? 0) + entry.credit;
			}
			if (days.every((d) => d.minutes === null)) {
				p.put("workforce_absence", key, { ...fields, start, end, minutes: null });
			} else {
				for (const [index, entry] of days.entries()) {
					const date = entry.day.toString();
					p.put("workforce_absence", index === 0 ? key : key + ":" + date, {
						...fields,
						start: date,
						end: date,
						minutes: entry.minutes,
					});
				}
			}
		});
	if (p.source.data.workforce_userleavehours.length)
		p.review.push("Review paid leave policy, sick duplicates and first day back.");
	return source;
}

/** My24 UserLeaveHours.set_duration stores hours away, not clock times, at either boundary. */
function allocateLeave(r: Row, weekly: (year: number) => number, review: (note: string) => void) {
	const start = Temporal.PlainDate.from(day(r.start_date)),
		last = Temporal.PlainDate.from(day(r.end_date));
	const span = start.until(last).days;
	if (span < 0 || span > 366) throw Error("invalid leave range");
	const duration = r.actual_duration || r.duration;
	const total = duration
		? minutes(duration)
		: r.actual_total_hours || r.actual_total_minutes
			? scaled(r.actual_total_hours, 60) + scaled(r.actual_total_minutes)
			: scaled(r.total_hours, 60) + scaled(r.total_minutes);
	if (total <= 0) throw Error("missing positive leave duration");
	function boundary(prefix: string, full: number) {
		const hours = r[prefix + "_hours"],
			rest = r[prefix + "_minutes"];
		if (flag(r[prefix + "_is_whole_day"]) || (!hours && !rest)) return full;
		return scaled(hours, 60) + scaled(rest);
	}
	// A whole day can say how long that person's days are, which their contract then doesn't.
	const own = (["start_date", "end_date"] as const).map((prefix) =>
		flag(r[prefix + "_is_whole_day"])
			? scaled(r[prefix + "_hours"], 60) + scaled(r[prefix + "_minutes"])
			: 0,
	);
	const length = own[0] && own[0] === own[1] && own[0] <= 1440 ? own[0] : 0;
	const days = Array.from(workingDays(start, last), (date) => {
		const contract = dailyMinutes(weekly(date.year));
		const full = length || contract;
		const credit =
			span === 0
				? total
				: date.equals(start)
					? boundary("start_date", full)
					: date.equals(last)
						? boundary("end_date", full)
						: full;
		if (credit <= 0 || credit > 1440) throw Error("leave exceeds a day or is empty");
		if (credit > contract) review("is longer than a contract day");
		return { day: date, credit, minutes: credit === contract ? null : credit };
	});
	const allocated = days.reduce((n, d) => n + d.credit, 0);
	// My24 also counted a first or last day in the weekend, which costs no leave here.
	const weekend = [start, last].filter((date) => date.dayOfWeek > 5).length;
	if (length && days.length && weekend && allocated + weekend * length === total)
		review("counted a weekend day, which was left out");
	else if (allocated !== total) throw Error("cannot allocate leave total to working days");
	return days;
}
