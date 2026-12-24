import { Temporal } from "temporal-polyfill";

import { vatOf } from "../../src/lib/amounts.ts";
import { totals } from "../../src/modules/quotations/model.ts";
import { defaults, leaveDays } from "../../src/modules/workforce/leave.ts";
import type { materials } from "./materials.ts";
import type { Job } from "./orders.ts";
import type { Plan } from "./plan.ts";
import { elapsed, minutes, money, scaled, travel } from "./source.ts";
import { activity } from "./time.ts";

type Stock = ReturnType<typeof materials>;
type Destination =
	| "order"
	| "order_time"
	| "workforce_time"
	| "workforce_absence"
	| "stock_movement"
	| "material"
	| "invoice"
	| "quotation";
// Only check rows owned by this import. Local business and other tenants must not enter totals.
function imported(table: Destination) {
	return (
		' from import_record r cross join "' +
		table +
		"\" t on t.organization_id=r.organization_id and t.id=json_extract(r.locator,'$.id') "
	);
}
const scope = " where r.organization_id=? and r.target=? ";
type Counts = Record<string, number>;
function check(p: Plan, name: string, source: Counts, target: Counts) {
	const differences = [...new Set([...Object.keys(source), ...Object.keys(target)])].filter(
		(k) => !Number.isSafeInteger(source[k] ?? 0) || (source[k] ?? 0) !== (target[k] ?? 0),
	);
	p.controls[name] = { source, target, differences };
	if (differences.length) p.errors.push(name + " mismatch: " + differences.join(", "));
}
function hours(p: Plan) {
	const source = {
		visits: 0,
		orderMinutes: 0,
		orderTravel: 0,
		otherEntries: 0,
		otherMinutes: 0,
		otherTravel: 0,
	};
	for (const row of p.source.data.mobile_assignedorderactivity) {
		const a = activity(row);
		source.visits++;
		source.orderMinutes += a.work_minutes + a.extra_minutes + a.correction_minutes;
		source.orderTravel += a.travel_to_minutes + a.travel_back_minutes;
	}
	for (const row of p.source.data.workforce_userworkhours) {
		source.otherEntries++;
		source.otherMinutes += elapsed(row.work_start, row.work_end) + minutes(row.work_correction);
		source.otherTravel += travel(row.travel_to) + travel(row.travel_back);
	}
	const target = {
		visits: 0,
		orderMinutes: 0,
		orderTravel: 0,
		otherEntries: 0,
		otherMinutes: 0,
		otherTravel: 0,
	};
	for (const row of p.db
		.prepare(
			"select t.work_minutes+t.extra_minutes+t.correction_minutes worked,t.travel_to_minutes+t.travel_back_minutes travel" +
				imported("order_time") +
				scope,
		)
		.iterate(p.org, "order_time")) {
		target.visits++;
		target.orderMinutes += Number(row.worked);
		target.orderTravel += Number(row.travel);
	}
	for (const row of p.db
		.prepare("select t.minutes,t.travel" + imported("workforce_time") + scope)
		.iterate(p.org, "workforce_time")) {
		target.otherEntries++;
		target.otherMinutes += Number(row.minutes);
		target.otherTravel += Number(row.travel);
	}
	check(p, "time", source, target);
}

function leave(p: Plan, source: Counts) {
	const target: Counts = {};
	const weekly = new Map<string, number>();
	for (const row of p.db
		.prepare("select engineer_id,year,weekly from workforce_contract where organization_id=?")
		.iterate(p.org))
		weekly.set([row.engineer_id, row.year].join("/"), Number(row.weekly));
	for (const row of p.db
		.prepare(
			'select t.engineer_id,t.start,t."end",t.minutes,t.state,t.paid' +
				imported("workforce_absence") +
				scope +
				" and t.type_id is not null",
		)
		.iterate(p.org, "workforce_absence")) {
		const period = {
			start: Temporal.PlainDate.from(String(row.start)),
			lastDay: Temporal.PlainDate.from(String(row.end)),
			minutes: row.minutes === null ? null : Number(row.minutes),
		};
		for (const { day, minutes } of leaveDays(
			period,
			(year) => weekly.get([row.engineer_id, year].join("/")) ?? defaults.weekly,
		)) {
			const group = [row.engineer_id, day.year, row.state, row.paid].join("/");
			target[group] = (target[group] ?? 0) + minutes;
		}
	}
	check(p, "leaveMinutesByWorkerYearStatePaid", source, target);
}

function inventory(p: Plan, { places, catalog }: Stock) {
	const source: Counts = {},
		target: Counts = {};
	const bins = new Map<number, string>([[0, "warehouse"]]);
	for (const [key, id] of places) bins.set(id ?? 0, key);
	const balances = new Map<string, number>();
	function count(side: Counts, material: number, location: number, quantity: number) {
		const bin = bins.get(location);
		if (!bin) throw Error("unmapped stock location");
		const key = material + "/" + bin;
		side[bin] = (side[bin] ?? 0) + quantity;
		balances.set(key, (balances.get(key) ?? 0) + (side === source ? quantity : -quantity));
	}
	for (const row of p.source.data.inventory_stocklocationinventory)
		count(
			source,
			catalog.get(row.material_id)!.id,
			places.get(row.location_id) ?? 0,
			scaled(row.amount, 100),
		);
	for (const row of p.db
		.prepare(
			"select t.material_id,l.location_id,t.quantity" +
				imported("stock_movement") +
				" left join stock_movement_location l on l.organization_id=t.organization_id and l.movement_id=t.id " +
				scope,
		)
		.iterate(p.org, "stock_movement")) {
		count(
			target,
			Number(row.material_id),
			Number(row.location_id),
			scaled(String(row.quantity), 100),
		);
	}
	check(p, "stockHundredthsBySourceLocation", source, target);
	for (const [key, value] of balances)
		if (value) p.errors.push("stock mismatch material/location " + key);
	const expected = new Map([...catalog.values()].map((item) => [item.id, item.stock]));
	for (const row of p.db
		.prepare("select t.id,t.stock" + imported("material") + scope)
		.iterate(p.org, "material")) {
		if (expected.get(Number(row.id)) !== scaled(String(row.stock), 100))
			p.errors.push("catalog stock mismatch " + row.id);
		expected.delete(Number(row.id));
	}
	if (expected.size) p.errors.push("missing catalog stock");
}

function financial(p: Plan, table: "quotation" | "invoice") {
	const headers = table === "invoice" ? "invoice_invoice" : "quotation_quotation";
	if (!Object.hasOwn(p.source.manifest.counts, headers)) {
		p.controls[table] = "unavailable in this export";
		return;
	}
	const source = { count: 0, net: 0, vat: 0, gross: 0 },
		target = { ...source },
		excluded = { ...source, unpriced: 0 };
	function add(bucket: typeof source, net: number, vat: number) {
		bucket.count++;
		bucket.net += net;
		bucket.vat += vat;
		bucket.gross += net + vat;
	}
	for (const row of p.source.data[headers]) {
		if (p.excluded(row)) {
			try {
				add(excluded, money(row, "total"), money(row, "vat"));
			} catch {
				excluded.unpriced++;
			}
		} else add(source, money(row, "total"), money(row, "vat"));
	}
	p.controls[table + "ExcludedCents"] = excluded;
	if (table === "quotation") {
		for (const r of p.db
			.prepare("select t.lines,t.discount,t.selected" + imported(table) + scope)
			.iterate(p.org, table)) {
			const value = totals(
				JSON.parse(String(r.lines)),
				Number(r.discount),
				JSON.parse(String(r.selected)),
			);
			add(target, value.net, value.vat);
		}
	} else {
		for (const r of p.db
			.prepare(
				"select t.vat_rate,sum(l.amount) net" +
					imported(table) +
					" cross join invoice_line l on l.organization_id=t.organization_id and l.invoice_id=t.id " +
					scope +
					"group by t.id",
			)
			.iterate(p.org, table)) {
			const net = Number(r.net);
			add(target, net, vatOf(net, Number(r.vat_rate)));
		}
	}
	check(p, table + "Cents", source, target);
}
export function reconcile(p: Plan, jobs: Map<string, Job>, stock: Stock, sourceLeave: Counts) {
	const source: Counts = {},
		target: Counts = {};
	for (const { status } of jobs.values()) source[status] = (source[status] ?? 0) + 1;
	if (jobs.size !== p.source.data.order_order.length) p.errors.push("missing source orders");
	for (const r of p.db
		.prepare("select t.status,count(*) n" + imported("order") + scope + "group by t.status")
		.iterate(p.org, "order"))
		target[String(r.status)] = Number(r.n);
	check(p, "ordersByMappedStatus", source, target);
	hours(p);
	leave(p, sourceLeave);
	inventory(p, stock);
	financial(p, "quotation");
	financial(p, "invoice");
}
