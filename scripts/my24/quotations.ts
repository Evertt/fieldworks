import { Temporal } from "temporal-polyfill";

import { amounts, totals, type Line } from "../../src/modules/quotations/model.ts";
import { importCode } from "./code.ts";
import type { materials } from "./materials.ts";
import type { Job } from "./orders.ts";
import type { OwnerOf } from "./people.ts";
import type { Plan } from "./plan.ts";
import {
	day,
	flag,
	group,
	hundredths,
	instant,
	lookup,
	money,
	required,
	type Row,
	scaled,
	unitPrice,
} from "./source.ts";

type Catalog = ReturnType<typeof materials>["catalog"];
function line(r: Row, catalog: Catalog): Line {
	const material = r.material_id ? lookup(catalog, r.material_id, "quoted material") : null;
	const quantity = hundredths(required(r.amount, "amount")) / 100;
	const vat = scaled(r.vat_type);
	const price = unitPrice(r, "price");
	const description = [
		r.material_name || r.old_material || r.material_identifier || r.cost_type,
		r.info,
		r.extra_description,
	]
		.filter(Boolean)
		.join(" · ");
	if (
		!description ||
		description.length > 200 ||
		quantity <= 0 ||
		quantity > 10000 ||
		vat < 0 ||
		vat > 100 ||
		price < 0 ||
		(material?.unit === "pcs" && !Number.isInteger(quantity))
	)
		throw Error("unsupported quotation line " + r.id);
	const result: Line = {
		description,
		kind: material ? "material" : r.cost_type === "work_hours" ? "labour" : "text",
		materialId: material?.id ?? null,
		quantity,
		unitPrice: price,
		vat,
		optional: false,
	};
	const sum = amounts(result, 0);
	if (sum.net !== money(r, "total") || sum.vat !== money(r, "vat"))
		throw Error("line totals differ " + r.id);
	return result;
}

export function quotations(p: Plan, ownerOf: OwnerOf, catalog: Catalog, jobs: Map<string, Job>) {
	const { data, manifest } = p.source;
	const lines = group(data.quotation_quotationline, "quotation_id");
	const offers = group(data.quotation_offer, "quotation_id");
	const orders = group(data.order_order, "quotation_id");
	const ids = new Set(data.quotation_quotation.map((q) => q.id));
	for (const table of ["quotation_quotationline", "quotation_offer"] as const)
		p.each(table, (r) => {
			if (!ids.has(r.quotation_id)) throw Error("missing quotation");
		});
	p.each("quotation_quotation", (r) => {
		let fields;
		try {
			const customer = ownerOf(r, true).customer;
			const number = importCode(r.quotation_id, "quotation");
			const title = required(r.name || r.description || number, "title");
			const parts = (lines.get(r.id) ?? []).map((l) => line(l, catalog));
			if (!parts.length || parts.length > 50 || title.length > 200)
				throw Error("check title and line count");
			const total = totals(parts, 0, []);
			if (total.net !== money(r, "total") || total.vat !== money(r, "vat"))
				throw Error("totals differ");
			const accepted = flag(r.accepted);
			const sent = (offers.get(r.id) ?? []).some((o) => flag(o.is_sent));
			const linked = orders.get(r.id) ?? [];
			if (
				linked.length > 1 ||
				linked.some((o) => ownerOf(o, true).customer !== customer) ||
				(!accepted && linked.length)
			)
				throw Error("ambiguous order link");
			const order = linked.length ? lookup(jobs, linked[0].id, "order").id : null;
			const start = r.definitive_date
				? Temporal.PlainDate.from(day(r.definitive_date))
				: Temporal.Instant.from(r.created).toZonedDateTimeISO(manifest.zone).toPlainDate();
			const days = scaled(required(r.quotation_expire_days, "expiry"));
			if (days < 0) throw Error("negative expiry");
			const state = accepted ? "accepted" : sent && !flag(r.preliminary) ? "sent" : "draft";
			fields = {
				number,
				version: 1,
				title,
				recipient:
					r.quotation_name ||
					String(
						p.db
							.prepare("select name from customer where organization_id=? and id=?")
							.get(p.org, customer)?.name,
					),
				customer_id: customer,
				expires: start.add({ days }).toString(),
				state,
				lines: JSON.stringify(parts),
				discount: 0,
				selected: "[]",
				created_at: instant(r.created),
				order_id: order,
				order_organization_id: order ? p.org : null,
			};
			if (state !== "draft")
				p.review.push(
					"quotation " + r.id + " customer-visible, check delivery and decision evidence",
				);
		} catch (error) {
			p.skip(
				"unsupported quotation",
				"quotation " +
					r.id +
					" and its lines: " +
					(error instanceof Error ? error.message : "unsupported"),
				[...(lines.get(r.id) ?? []), ...(offers.get(r.id) ?? [])],
			);
			return;
		}
		for (const input of [...(lines.get(r.id) ?? []), ...(offers.get(r.id) ?? [])]) p.include(input);
		p.put("quotation", r.id, fields);
	});
}
