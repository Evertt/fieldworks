import { orderTypes, type OrderStatus } from "../../src/lib/models.ts";
import { importCode } from "./code.ts";
import { conditions } from "./conditions.ts";
import { address, country, placeOf, type OwnerOf, type Worker } from "./people.ts";
import type { Plan } from "./plan.ts";
import {
	day,
	flag,
	group,
	instant,
	local,
	lookup,
	minute,
	required,
	scaled,
	type Row,
} from "./source.ts";
import { activity } from "./time.ts";

function statuses(p: Plan, ownerOf: OwnerOf) {
	const customers = new Map<string, number>();
	const sharing = group(p.source.data.customer_customer, "customer_id");
	p.each("customer_customer", (r) => {
		// A shared code can't say which customer a rule is about.
		if (r.customer_id && sharing.get(r.customer_id)?.length === 1)
			customers.set(r.customer_id, ownerOf({ customer_id: r.id }).customer);
	});
	const codes = new Map<
		string,
		{ id: number; name: string; roles: string[]; end: number; start: number }
	>();
	const partners = new Set(p.source.data.partner_partner.map((r) => r.id));
	const roles = group(p.source.data.statuscode_statuscoderole, "statuscode_id");
	p.each("statuscode_statuscode", (r) => {
		for (const role of roles.get(r.id) ?? []) p.include(role);
		const id = p.id("progress_status", r.id, {
			name: required(r.statuscode, "status code"),
			position: scaled(r.id),
			active: Number(r.code_type === "order"),
			engineers: 0,
			customers: 0,
			tone: "neutral",
		});
		codes.set(r.id, {
			id,
			name: r.statuscode,
			roles: [r.settings_key, ...(roles.get(r.id) ?? []).map((role) => role.settings_key)],
			end: flag(r.end_order),
			start: flag(r.start_order),
		});
	});
	p.each("statuscode_statuscoderole", (r) => {
		lookup(codes, r.statuscode_id, "status code");
	});
	p.each("statuscode_action", (r) => {
		const status = lookup(codes, r.statuscode_id, "trigger");
		if (r.company_partner_id && !partners.has(r.company_partner_id))
			throw Error("unknown action partner");
		if (r.num_days || r.num_days_model_field)
			p.review.push("action " + r.id + " date window needs rebuilding before activation");
		const filters = conditions(r, customers);
		if (!filters)
			p.review.push(
				"action " + r.id + " unsupported expression. No customers match until rebuilt.",
			);
		const mail = r.type === "email";
		const assigned = r.type === "email_assigned";
		const direct = mail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.address);
		const rule = p.id("automation", r.id, {
			only_types: JSON.stringify([...(filters?.types ?? [])]),
			only_priorities: JSON.stringify([...(filters?.priorities ?? [])]),
			limit_customers: Number(!filters || filters.ids.size > 0),
			name: [r.sequence, r.name || r.type].join(" · "),
			enabled: 0,
			trigger: "status",
			status_id: status.id,
			to_customer: 0,
			to_reporter: 0,
			to_engineers: Number(assigned),
			address: direct ? r.address : null,
			subject: r.subject || null,
			body: r.template || r.description || null,
			alert: Number(!assigned && !direct),
		});
		if (filters)
			for (const customer of filters.ids)
				p.put("automation_customer", r.id + ":" + customer, {
					automation_id: rule,
					customer_id: customer,
				});
		p.review.push(
			"action " +
				r.id +
				" disabled (" +
				r.type +
				"). " +
				(!assigned && !direct ? "Office alert placeholder. " : "") +
				"Check recipients, conditions, timing and template.",
		);
	});
	return codes;
}
export interface Job {
	customer: number;
	id: number;
	number: string;
	status: OrderStatus;
	created: number;
}
export function orders(
	p: Plan,
	ownerOf: OwnerOf,
	person: { workers: Map<string, Worker>; engineers: Map<string, Worker> },
	peers: Map<string, { peer: string; id: number }>,
) {
	const { data, manifest } = p.source;
	const codes = statuses(p, ownerOf);
	const history = group(data.order_status, "order_id");
	const assigned = group(data.mobile_assignedorder, "order_id");
	const assignments = new Map(data.mobile_assignedorder.map((r) => [r.id, r]));
	const visits = group(data.mobile_assignedorderactivity, "assigned_order_id");
	const jobs = new Map<string, Job>();
	p.each("order_order", (r) => {
		const owner = ownerOf(r, true);
		const number = importCode(r.order_id, "order");
		if (r.start_date && !r.start_time)
			p.review.push("order " + r.id + " date-only start at local midnight");
		const start = local(r.start_date, minute(r.start_time), manifest.zone);
		let end = r.end_time ? local(r.end_date, minute(r.end_time), manifest.zone) : null;
		if (end !== null && (start === null || end <= start)) {
			p.review.push("order " + r.id + " planned end isn't after its start, end omitted");
			end = null;
		}
		if (r.end_date && !r.end_time) {
			day(r.end_date);
			p.review.push("order " + r.id + " end day without clock omitted");
		}
		const crew = new Map<number, Worker>();
		const tasks = assigned.get(r.id) ?? [];
		const entries = [];
		for (const a of tasks) {
			p.include(a);
			if (a.alt_start_date || a.alt_end_date || a.alt_start_time || a.alt_end_time)
				p.review.push("assignment " + a.id + " individual schedule differs, order window used");
			if (a.engineer_id && a.student_user_id) throw Error("ambiguous assignment");
			const worker =
				a.engineer_id || a.student_user_id
					? lookup(
							person.engineers,
							a.engineer_id
								? "user_engineer:" + a.engineer_id
								: "user_studentuser:" + a.student_user_id,
							"assigned worker",
						)
					: undefined;
			if (worker) crew.set(worker.id, worker);
			else p.review.push("assignment " + a.id + " no current engineer");
			for (const v of visits.get(a.id) ?? []) {
				p.include(v);
				const by = v.user_id ? person.workers.get(v.user_id) : worker;
				if (!by) p.review.push("activity " + v.id + " name only");
				entries.push({ key: v.id, values: activity(v, by) });
			}
		}
		const [lead, ...others] = crew.values();
		if (tasks.length > crew.size)
			p.review.push("order " + r.id + " repeated or anonymous assignments collapsed");
		const events = history.get(r.id) ?? [];
		const created = instant(r.created);
		let status: OrderStatus = start && lead ? "scheduled" : "quote";
		let completed: number | null = null;
		if (tasks.some((a) => a.started && !a.ended)) status = "in_progress";
		if (tasks.length && tasks.every((a) => a.ended)) {
			status = "completed";
			completed = Math.max(...tasks.map((a) => instant(a.ended)));
		}
		let rejected = false;
		let cancelled = false;
		let last = 0;
		for (const event of events) {
			const code = codes.get(event.statuscode_id);
			const at = instant(event.created);
			if (at < last) p.review.push("order " + r.id + " history times out of source ID order");
			last = at;
			if (code?.roles.includes("order_rejected_status")) rejected = true;
			if (code?.roles.includes("order_accepted_status")) rejected = false;
			// A tenant names its own cancelled status, which has no role to know it by.
			cancelled = /^((order|opdracht) )?(geannuleerd|cancell?ed)\b/i.test(
				event.status?.trim() || code?.name || "",
			);
			if (code?.end && !tasks.some((a) => !a.ended)) {
				completed = completed ?? at;
				status = "completed";
			} else if (code?.start && !completed) status = "in_progress";
		}
		flag(r.customer_order_accepted);
		if (rejected || cancelled) status = "cancelled";
		else if (r.customer_order_accepted === "false") status = "awaiting_acceptance";
		else if (status !== "completed" && manifest.day && r.end_date && r.end_date < manifest.day) {
			// My24 has no closing step: an order is past once its last day is (OrderManager.get_all_past).
			p.review.push("order " + r.id + " closed from " + status + ", its last day is past");
			status = "completed";
			completed = Math.max(created, end ?? local(r.end_date, "12:00", manifest.zone)!);
		}
		if (status !== "completed") completed = null;
		if (status === "quote" || status === "scheduled")
			p.review.push("order " + r.id + " inferred " + status + " from schedule and crew");
		if (!/\d$/.test(number))
			p.review.push("order " + r.id + " number has no trailing decimal sequence");
		const type = orderTypes.find((t) => t === r.order_type?.toLowerCase()) ?? "other";
		const minutes = entries.reduce(
			(sum, { values: v }) => sum + v.work_minutes + v.extra_minutes + v.correction_minutes,
			0,
		);
		const id = p.id("order", r.id, {
			number,
			external_id: r.external_identifier || "my24:" + manifest.member + ":" + r.id,
			customer_id: owner.customer,
			engineer_id: lead?.id ?? null,
			type,
			status,
			priority: "normal",
			description: r.description || r.order_name || number,
			scheduled_for: start,
			scheduled_until: end,
			customer_reference: r.customer_reference || null,
			purchase_number: r.purchase_number || r.order_reference || null,
			contact_name: r.order_contact || null,
			contact_email: r.order_email || null,
			contact_phone: r.order_tel || r.order_mobile || null,
			planning_remarks:
				[
					r.planning_remarks,
					r.remarks,
					type === "other" && r.order_type,
					r.purchase_number && r.order_reference,
				]
					.filter(Boolean)
					.join("\n") || null,
			customer_remarks: r.customer_remarks || null,
			completed_at: completed,
			labor_hours: Math.round((minutes * 100) / 60) / 100,
			created_at: created,
		});
		jobs.set(r.id, { id, number, status, created, customer: owner.customer });
		let site = owner.site;
		if (
			r.order_address &&
			address(r.order_address, r.order_postal, r.order_city) !== owner.address
		) {
			site = p.id("customer_site", "order:" + r.id, {
				customer_id: owner.customer,
				name: r.order_name || number,
				address: r.order_address,
				postal_code: r.order_postal || "",
				city: r.order_city || "",
				country: country(r.order_country_code),
				...placeOf(r),
			});
			p.review.push(
				"order " + r.id + " separate address. Unit sites take precedence on customer work records.",
			);
		}
		p.put("order_site", r.id, { order_id: id, site_id: site, customer_id: owner.customer });
		if (status === "awaiting_acceptance")
			p.put("order_request", r.id, {
				order_id: id,
				reporter_name: r.order_contact || r.order_name || "My24",
			});
		for (const worker of others)
			p.put("order_colleague", r.id + ":" + worker.id, { order_id: id, engineer_id: worker.id });
		for (const entry of entries) p.put("order_time", entry.key, { order_id: id, ...entry.values });
		if (r.org_member_id) {
			const peer = peers.get(r.org_member_id);
			p.review.push("order " + r.id + " partner copy, no live sync");
			if (peer)
				p.put("partner_share", r.id, {
					partner_id: peer.id,
					order_id: id,
					incoming: 1,
					key: "my24:" + p.org + ":" + r.id,
					path: JSON.stringify([peer.peer, p.org]),
					number: r.org_order_pk || number,
					status: "withdrawn",
					brief: JSON.stringify({
						description: r.description || "",
						priority: "normal",
						day: r.start_date || null,
					}),
					conflicts: "[]",
				});
		}
	});
	const assignment = (r: Row) => lookup(assignments, r.assigned_order_id, "assignment");
	p.each("mobile_assignedorder", (r) => {
		lookup(jobs, r.order_id, "order");
		if (r.started) instant(r.started);
		if (r.ended && instant(r.ended) < (r.started ? instant(r.started) : -Infinity))
			p.review.push("assignment " + r.id + " ends before it starts");
	});
	p.each("mobile_assignedorderactivity", (r) => {
		assignment(r);
	});
	let legacy: number | undefined;
	let uncoded = 0;
	p.each("order_status", (r) => {
		const job = lookup(jobs, r.order_id, "order");
		const known = codes.get(r.statuscode_id);
		if (!known) uncoded++;
		// Most of the history is text without a code. The text is the note, under one status of its own.
		legacy ??= known
			? undefined
			: p.id("progress_status", "legacy", {
					name: "My24",
					position: 0,
					tone: "neutral",
					active: 0,
					customers: 0,
					engineers: 0,
				});
		const status = known?.id ?? legacy!;
		let task = assignments.get(r.assignedorder_id);
		if (!task && r.assignedorder_id && r.assignedorder_id !== "0")
			p.review.push("status " + r.id + " unresolved assignment");
		if (task && task.order_id !== r.order_id) {
			p.review.push("status " + r.id + " assignment belongs to another order, name omitted");
			task = undefined;
		}
		p.put("order_progress", r.id, {
			order_id: job.id,
			status_id: status,
			note: r.status?.trim() ? r.status : (known?.name ?? "My24 #" + r.id),
			user_name: task?.username || "My24",
			created_at: instant(r.created),
		});
	});
	if (uncoded) p.review.push(uncoded + " statuses without a code, kept as text for the office");
	return { jobs, assignment };
}
