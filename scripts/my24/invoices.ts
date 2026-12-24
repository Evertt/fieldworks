import { lineAmount, vatOf } from "../../src/lib/amounts.ts";
import type { Job } from "./orders.ts";
import type { Plan } from "./plan.ts";
import { flag, group, instant, lookup, money, required, scaled } from "./source.ts";

// An issued bill is not proof of an outstanding debt. Never guess a payment state.
export function invoices(p: Plan, jobs: Map<string, Job>) {
	const { data, manifest } = p.source;
	if (!Object.hasOwn(manifest.counts, "invoice_invoice")) {
		p.review.push("Older export without invoice controls. Export again to check invoices.");
		return;
	}
	const lines = group(data.invoice_invoiceline, "invoice_id");
	const ids = new Set(data.invoice_invoice.map((r) => r.id));
	const byOrder = group(data.invoice_invoice, "order_id");
	p.each("invoice_invoiceline", (r) => {
		if (!ids.has(r.invoice_id)) throw Error("missing invoice");
	});
	p.each("invoice_invoice", (r) => {
		const children = lines.get(r.id) ?? [];
		let draft;
		try {
			if (!flag(r.preliminary) || r.definitive_date)
				throw Error("verify issued invoice and payment history");
			const number = required(r.invoice_id, "invoice number");
			if (
				/[/?#\\\p{Cc}]/u.test(number) ||
				number === "." ||
				number === ".." ||
				/\d{16,}$/.test(number)
			)
				throw Error("unsafe invoice number");
			const job = lookup(jobs, r.order_id, "invoice order");
			if (job.status !== "completed" || byOrder.get(r.order_id)?.length !== 1)
				throw Error("check order billing");
			const rate = scaled(required(r.vat_type, "rate"), 100) / 100;
			const days = scaled(required(r.term_of_payment_days, "terms"));
			if (rate < 0 || rate > 100 || days < 0 || days > 365 || !children.length)
				throw Error("check terms, VAT and line count");
			const items = children.map((row) => {
				const quantity = scaled(required(row.amount, "quantity"), 100) / 100;
				const price = money(row, "price");
				const amount = lineAmount(quantity, price);
				if (
					quantity <= 0 ||
					scaled(row.vat_type, 100) !== scaled(r.vat_type, 100) ||
					amount !== money(row, "total") ||
					vatOf(amount, rate) !== money(row, "vat")
				)
					throw Error("unsupported amount or VAT");
				return {
					id: row.id,
					fields: {
						order_id: job.id,
						description: required(row.description, "description"),
						quantity,
						unit_price: price,
						amount,
					},
				};
			});
			const net = items.reduce((n, item) => n + item.fields.amount, 0);
			if (
				!Number.isSafeInteger(net) ||
				net !== money(r, "total") ||
				vatOf(net, rate) !== money(r, "vat") ||
				children.reduce((sum, row) => sum + money(row, "vat"), 0) !== money(r, "vat")
			)
				throw Error("totals differ");
			draft = {
				items,
				header: {
					number,
					customer_id: job.customer,
					status: "draft",
					payment_term_days: days,
					vat_rate: rate,
					notes: [r.reference, r.description].filter(Boolean).join("\n") || null,
					created_at: instant(r.created),
				},
			};
		} catch (e) {
			p.skip(
				"unsupported invoice",
				"invoice " + r.id + " and its lines: " + (e instanceof Error ? e.message : "unsupported"),
				children,
			);
			return;
		}
		for (const input of children) p.include(input);
		const invoice_id = p.id("invoice", r.id, draft.header);
		for (const item of draft.items) p.put("invoice_line", item.id, { invoice_id, ...item.fields });
	});
}
