import { holdsStock, materialUnits } from "../../src/modules/materials/model.ts";
import type { orders } from "./orders.ts";
import type { equipment } from "./people.ts";
import type { Plan } from "./plan.ts";
import { group, lookup, money, required, scaled } from "./source.ts";

export function materials(
	p: Plan,
	units: ReturnType<typeof equipment>,
	{ jobs, assignment }: ReturnType<typeof orders>,
) {
	const balances = group(p.source.data.inventory_stocklocationinventory, "material_id");
	const catalog = new Map<
		string,
		{ id: number; stock: number; price: number; unit: string; used: number }
	>();
	p.each("inventory_material", (r) => {
		const sku = r.identifier || "MY24-" + r.id;
		const unit = materialUnits.find((u) => u === r.unit?.toLowerCase()) ?? "pcs";
		if (unit !== r.unit?.toLowerCase()) p.review.push("material " + r.id + " check piece unit");
		const price = money(r, "price_selling");
		const stock = (balances.get(r.id) ?? []).reduce(
			(n, b) => n + scaled(required(b.amount, "stock amount"), 100),
			0,
		);
		if (!Number.isSafeInteger(stock) || (unit === "pcs" && stock % 100))
			throw Error("invalid stock");
		const id = p.id("material", r.id, {
			sku,
			name: required(r.name, "material name"),
			unit,
			unit_price: price,
			stock: stock / 100,
		});
		catalog.set(r.id, { id, stock, price, unit, used: 0 });
	});
	p.each("inventory_stocklocationinventory", (r) => {
		lookup(catalog, r.material_id, "material");
	});
	const mutations = new Map<string, string>();
	const attached = new Set<string>();
	const positions = new Map<number, number>();
	for (const table of ["order_orderline", "mobile_assignedordermaterial"] as const)
		p.each(table, (r) => {
			const mobile = table === "mobile_assignedordermaterial";
			const job = lookup(jobs, mobile ? assignment(r).order_id : r.order_id, "order");
			const key = table + ":" + r.id;
			if (r.equipment_id) {
				const unit = lookup(units, r.equipment_id, "unit");
				const pair = job.id + ":" + unit.id;
				if (!attached.has(pair)) {
					const position = positions.get(job.id) ?? 0;
					p.put("order_unit", key, {
						order_id: job.id,
						equipment_id: unit.id,
						customer_id: unit.customer,
						position,
					});
					positions.set(job.id, position + 1);
					attached.add(pair);
				}
			}
			const material = r.material_relation_id || r.material_id;
			const amount = scaled(r.amount, 100);
			if (material) lookup(catalog, material, "material");
			if (r.price_selling) money(r, "price_selling");
			const note = [
				r.product,
				r.location,
				r.remarks,
				r.material_name,
				r.material_identifier,
				!material && r.amount,
				!material && r.price_selling,
			]
				.filter(Boolean)
				.join(" · ");
			if (note) p.put("order_note", key, { order_id: job.id, text: note, created_at: job.created });
			if (!material || !amount) {
				if (!r.equipment_id || (r.price_selling && money(r, "price_selling")))
					p.review.push(key + " no billable material, check free line and price");
				return;
			}
			const part = lookup(catalog, material, "material");
			if (mobile) p.review.push(key + " uses catalog price, verify against planned lines");
			if (amount < 0 || (part.unit === "pcs" && amount % 100))
				throw Error("invalid material quantity");
			if (r.mutation_simple_id) {
				const signature = [job.id, part.id, amount].join("/");
				const prior = mutations.get(r.mutation_simple_id);
				if (prior) {
					if (prior !== signature) throw Error("stock mutation disagrees between lines");
					p.skipped.push(key + " shared sale already counted");
					return;
				}
				mutations.set(r.mutation_simple_id, signature);
			}
			p.put("order_line", key, {
				order_id: job.id,
				material_id: part.id,
				quantity: amount / 100,
				unit_price: r.price_selling ? money(r, "price_selling") : part.price,
			});
			if (holdsStock(job.status)) {
				part.used += amount;
				p.put("stock_movement", key, {
					material_id: part.id,
					order_id: job.id,
					order_number: job.number,
					quantity: -amount / 100,
					kind: "consumption",
					created_at: job.created,
				});
			}
		});
	// The exported snapshot is the closing balance, after all historical consumption.
	for (const [key, part] of catalog) {
		if (!Number.isSafeInteger(part.stock + part.used)) throw Error("stock exceeds precision");
		p.put("stock_movement", "opening:" + key, {
			material_id: part.id,
			quantity: (part.stock + part.used) / 100,
			kind: "opening_balance",
			created_at: 0,
		});
	}
	if (catalog.size)
		p.review.push(
			"Reconstructed opening balances from total stock and held order lines. Check unlinked mobile sales and price basis.",
		);
}
