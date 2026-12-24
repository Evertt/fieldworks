import type { Job } from "./orders.ts";
import type { Worker } from "./people.ts";
import type { Plan } from "./plan.ts";
import { flag, group, local, lookup, scaled, type Row } from "./source.ts";

function place(row: Row, side: "start" | "end") {
	return (
		["name", "address", "postal", "city", "country_code"]
			.map((field) => row[side + "_" + field])
			.filter(Boolean)
			.join(", ") || null
	);
}

/** TripOrder uses the appointments' local date and time. A historical acceptance
 * records availability only. The assigned orders themselves confer portal access. */
export function trips(p: Plan, workers: Map<string, Worker>, jobs: Map<string, Job>) {
	const { data, manifest } = p.source;
	const byTrip = group(data.mobile_triporder, "trip_id");
	const dates = new Map(
		data.order_order.map((o) => [o.id, [o.start_date, o.start_time].join(" ")]),
	);
	const ids = new Map<string, number>();
	const positions = new Map<string, number>();
	p.each("mobile_trip", (r) => {
		const links = byTrip.get(r.id) ?? [];
		links.sort(
			(a, b) =>
				lookup(dates, a.order_id, "order").localeCompare(lookup(dates, b.order_id, "order")) ||
				Number(a.id) - Number(b.id),
		);
		links.forEach((s, i) => positions.set(s.id, i + 1));
		const required = scaled(r.required_users);
		if (required < 1) throw Error("invalid trip size");
		ids.set(
			r.id,
			p.id("trip", r.id, {
				description: r.description || "My24 #" + r.id,
				required,
				stop_count: links.length,
				starts_at: flag(r.start_datetime_from_first_order)
					? null
					: local(r.start_date, r.start_time, manifest.zone),
				ends_at: flag(r.end_datetime_from_last_order)
					? null
					: local(r.end_date, r.end_time, manifest.zone),
				start_place: flag(r.start_location_from_first_order) ? null : place(r, "start"),
				end_place: flag(r.end_location_from_last_order) ? null : place(r, "end"),
				closed: Number(!links.length),
			}),
		);
	});
	p.each("mobile_triporder", (r) =>
		p.id("trip_stop", r.id, {
			trip_id: lookup(ids, r.trip_id, "trip"),
			order_id: lookup(jobs, r.order_id, "order").id,
			position: lookup(positions, r.id, "trip position"),
		}),
	);
	p.each("mobile_usertripavailability", (r) =>
		p.id("trip_offer", r.id, {
			trip_id: lookup(ids, r.trip_id, "trip"),
			engineer_id: lookup(workers, r.user_id, "trip worker").id,
			accepted: flag(r.is_accepted),
		}),
	);
}
