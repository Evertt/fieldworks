import { Temporal } from "temporal-polyfill";

import { lineAmount } from "../../src/lib/amounts.ts";
import { MAX_LINES } from "../../src/modules/purchasing/model.ts";
import { importCode } from "./code.ts";
import type { materials } from "./materials.ts";
import type { Plan } from "./plan.ts";
import { day, group, instant, lookup, money, required, scaled } from "./source.ts";

const normalize = (value: string) => value?.trim().toLowerCase();
const join = (parts: string[]) => parts.filter(Boolean).join("\n") || null;
const count = (value: string) => {
	const n = scaled(required(value, "quantity"));
	if (n < 0) throw Error("negative quantity");
	return n;
};

export function purchasing(p: Plan, catalog: ReturnType<typeof materials>["catalog"]) {
	const data = p.source.data;
	const suppliers = new Map<string, number>();
	const names = new Map<string, Set<number>>();
	const repeated = group(
		data.inventory_supplier.map((r) => ({ ...r, name: normalize(r.name) })),
		"name",
	);
	p.each("inventory_supplier", (r) => {
		const label = r.name?.trim() || r.identifier || "My24 #" + r.id;
		const ambiguous = !r.name?.trim() || (repeated.get(normalize(label))?.length ?? 0) > 1;
		const name = ambiguous ? label + " (#" + r.id + ")" : label;
		if (ambiguous) p.review.push("supplier " + r.id + " check generated display name");
		const id = p.id("supplier", r.id, {
			name,
			contact_name: r.contact || null,
			email: r.email || null,
			phone: r.tel || r.mobile || null,
			address: r.address || null,
			postal_code: r.postal || null,
			city: r.city || null,
			remarks: join([
				r.remarks,
				r.identifier,
				r.external_identifier,
				r.state,
				r.country_code,
				r.tel && r.mobile,
			]),
		});
		suppliers.set(r.id, id);
		for (const key of [r.name, r.identifier].map(normalize).filter(Boolean)) {
			const ids = names.get(key) ?? new Set<number>();
			ids.add(id);
			names.set(key, ids);
		}
	});
	const costs = new Map<string, number>();
	p.each("inventory_material", (r) => {
		const cost = money(r, "price_purchase");
		if (cost < 0) throw Error("negative purchase price");
		costs.set(r.id, cost);
		const candidates = names.get(normalize(r.supplier));
		const supplier = r.supplier_relation_id
			? lookup(suppliers, r.supplier_relation_id, "supplier")
			: candidates?.size === 1
				? [...candidates][0]
				: null;
		if (!supplier) {
			if (cost || r.supplier)
				p.review.push("material " + r.id + " no unique supplier, no default purchase cost saved");
			return;
		}
		p.put("material_supplier", r.id, {
			material_id: lookup(catalog, r.id, "material").id,
			supplier_id: supplier,
			unit_cost: cost,
		});
	});
	const orders = new Set(data.inventory_purchaseorder.map((r) => r.id));
	const lines = new Map(data.inventory_purchaseordermaterial.map((r) => [r.id, r]));
	const receipts = group(data.inventory_purchaseorderentry, "purchase_order_material_id");
	const received = new Map<string, number>();
	p.each("inventory_purchaseorderentry", (r) => {
		const line = lookup(lines, r.purchase_order_material_id, "purchase line");
		if (
			!line.purchase_order_id ||
			(r.purchase_order_id && r.purchase_order_id !== line.purchase_order_id)
		)
			throw Error("receipt without matching purchase order");
		if (r.entry_date) day(r.entry_date);
		const total = (received.get(line.id) ?? 0) + count(r.amount);
		if (!Number.isSafeInteger(total)) throw Error("receipt exceeds precision");
		received.set(line.id, total);
	});
	p.each("inventory_purchaseordermaterial", (r) => {
		if (!r.purchase_order_id) {
			p.skip("unattached line", "purchase line " + r.id + " unattached to an order");
			return;
		}
		if (!orders.has(r.purchase_order_id)) throw Error("unknown purchase order");
	});
	p.each("inventory_purchaseorderstatus", (r) => {
		if (!orders.has(r.purchase_order_id)) throw Error("unknown purchase order");
		instant(r.created);
	});
	const statuses = group(data.inventory_purchaseorderstatus, "purchase_order_id");
	const items = group(data.inventory_purchaseordermaterial, "purchase_order_id");
	if (lines.size)
		p.review.push(
			"Purchase lines use current material purchase prices. Verify historical costs. Entries only set received, stock already includes receipts.",
		);
	p.each("inventory_purchaseorder", (r) => {
		const parts = (items.get(r.id) ?? []).map((line) => {
			p.include(line);
			for (const entry of receipts.get(line.id) ?? []) p.include(entry);
			const quantity = count(line.amount);
			const came = received.get(line.id) ?? 0;
			if (!quantity || came > quantity || line.remarks)
				p.review.push("purchase line " + line.id + " check quantity or archived remarks");
			const cost = lookup(costs, line.material_id, "purchase cost");
			if (!Number.isSafeInteger(lineAmount(quantity, cost) * 100))
				throw Error("line cost exceeds precision");
			return {
				key: line.id,
				material_id: lookup(catalog, line.material_id, "material").id,
				quantity,
				received: came,
				unit_cost: cost,
			};
		});
		const history = (statuses.get(r.id) ?? []).sort((a, b) =>
			Temporal.Instant.compare(a.created, b.created),
		);
		const last = history.at(-1);
		if (last) p.include(last);
		const label = normalize(last?.status ?? "");
		const cancelled = /^(cancelled|canceled|geannuleerd|vervallen)$/.test(label);
		const draft = /^(draft|concept)$/.test(label);
		const ordered = /^(ordered|besteld|sent|verzonden)$/.test(label);
		const markedReceived = /^(received|delivered|ontvangen|geleverd)$/.test(label);
		const complete =
			parts.length > 0 && parts.every((l) => l.quantity > 0 && l.received >= l.quantity);
		const partial = parts.some((l) => l.received > 0);
		const status = cancelled
			? "cancelled"
			: complete
				? "received"
				: partial || ordered || markedReceived
					? "ordered"
					: "draft";
		if (
			!parts.length ||
			(markedReceived && !complete) ||
			(!draft && !ordered && !cancelled && !complete) ||
			(draft && partial) ||
			r.description
		)
			p.review.push(
				"purchase order " + r.id + " check mapped state " + status + " and archived source details",
			);
		if (status === "draft" && parts.length > MAX_LINES)
			throw Error("split draft before import, maximum lines: " + MAX_LINES);
		const id = p.id("purchase_order", r.id, {
			number: importCode(r.purchase_order_id, "purchase"),
			supplier_id: lookup(suppliers, r.supplier_id, "supplier"),
			status,
			expected_on: r.expected_entry_date ? day(r.expected_entry_date) : null,
			reference: r.order_reference || null,
			remarks: r.supplier_remarks || null,
			created_at: instant(r.created),
			ordered_at: ordered && last ? instant(last.created) : null,
		});
		for (const { key, ...fields } of parts)
			p.id("purchase_line", key, { purchase_order_id: id, ...fields });
	});
}
