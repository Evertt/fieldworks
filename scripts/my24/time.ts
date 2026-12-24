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
	const worker = (r: Row) => lookup(workers, r.user_id, "workforce user").id;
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
	for (const table of ["workforce_userleavehours", "workforce_usersickleave"] as const)
		p.each(table, (r) => {
			const illness = table === "workforce_usersickleave";
			const sick = illness || flag(r.is_sick);
			const start = day(r.start_date);
			const end = r.end_date ? day(r.end_date) : null;
			if ((end && end < start) || (!sick && !end)) throw Error("invalid absence range");
			const duration = r.actual_duration || r.duration;
			const total = duration
				? minutes(duration)
				: r.actual_total_hours || r.actual_total_minutes
					? scaled(r.actual_total_hours, 60) + scaled(r.actual_total_minutes)
					: scaled(r.total_hours, 60) + scaled(r.total_minutes);
			if (!sick && total <= 0) throw Error("missing positive leave duration");
			p.put("workforce_absence", table + ":" + r.id, {
				engineer_id: worker(r),
				type_id: sick
					? null
					: lookup(options, "workforce_leavetype:" + r.leave_type_id, "leave type"),
				start,
				end,
				minutes: sick ? null : total,
				paid: sick ? 0 : lookup(paid, r.leave_type_id, "leave type"),
				state: flag(r.is_rejected)
					? "rejected"
					: flag(illness ? r.created_is_confirmed : r.is_accepted)
						? "approved"
						: "pending",
				reason: r.description || null,
			});
		});
	if (p.source.data.workforce_userleavehours.length)
		p.review.push("Review paid leave policy, sick duplicates and first day back.");
}
