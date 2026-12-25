import { holdsStock, materialUnits } from "../../src/modules/materials/model.ts";
import type { orders } from "./orders.ts";
import type { equipment } from "./people.ts";
import type { Plan } from "./plan.ts";
import { group, hundredths, lookup, required, scaled, unitPrice } from "./source.ts";

const units: Record<string, (typeof materialUnits)[number]> = {
	meter: "m",
	"per meter": "m",
	liter: "l",
	"per liter": "l",
	kilo: "kg",
};
/** What a source unit counts in: free text there, mostly pieces or the size of a pack. */
function unitOf(raw: string) {
	const text = raw?.trim().toLowerCase();
	return materialUnits.find((u) => u === text) ?? units[text] ?? "pcs";
}

export function materials(
	p: Plan,
	equipped: ReturnType<typeof equipment>["units"],
	{ jobs, assignment }: ReturnType<typeof orders>,
) {
	const places = new Map<string, number | null>();
	const matches = p.source.data.inventory_stocklocation.filter((r) =>
		[r.name, r.identifier].some((s) => /^(warehouse|magazijn|hoofdmagazijn)$/i.test(s?.trim())),
	);
	const warehouse = matches.length === 1 ? matches[0].id : null;
	p.review.push(
		warehouse
			? "Warehouse = inventory_stocklocation #" +
					warehouse +
					" (unique warehouse label), no location row"
			: "No unique warehouse label. All source places kept separately, unlocated lines use warehouse.",
	);
	p.each("inventory_stocklocation", (r) => {
		if (r.id === warehouse)
			p.skip("implicit warehouse", "stock location " + r.id + " mapped to the default warehouse");
		const name = [r.name, r.identifier].filter(Boolean).join(" · ") || "My24 #" + r.id;
		places.set(r.id, r.id === warehouse ? null : p.id("stock_location", r.id, { name, active: 1 }));
	});
	const place = (id: string) => (id ? lookup(places, id, "stock location") : null);
	const skus = new Set<string>();
	const balances = group(p.source.data.inventory_stocklocationinventory, "material_id");
	const catalog = new Map<
		string,
		{ id: number; stock: number; price: number; unit: string; opening: Map<string, number> }
	>();
	p.each("inventory_material", (r) => {
		let sku = r.identifier || "MY24-" + r.id;
		if (skus.has(sku)) {
			sku += "-" + r.id;
			p.review.push("material " + r.id + " shares its article number, source ID added");
		}
		skus.add(sku);
		const unit = unitOf(r.unit);
		if (unit !== r.unit?.toLowerCase()) p.review.push("material " + r.id + " check piece unit");
		const price = unitPrice(r, "price_selling");
		const opening = new Map<string, number>([["", 0]]);
		for (const b of balances.get(r.id) ?? []) {
			p.include(b);
			const key = place(required(b.location_id, "location")) ? b.location_id : "";
			const delta = scaled(required(b.amount, "stock amount"), 100);
			if (unit === "pcs" && delta % 100) throw Error("fractional pieces");
			opening.set(key, (opening.get(key) ?? 0) + delta);
		}
		const stock = [...opening.values()].reduce((a, b) => a + b, 0);
		if (!Number.isSafeInteger(stock) || (unit === "pcs" && stock % 100))
			throw Error("invalid stock");
		const id = p.id("material", r.id, {
			sku,
			name: r.name?.trim() ? r.name : sku,
			unit,
			unit_price: price,
			stock: stock / 100,
		});
		catalog.set(r.id, { id, stock, price, unit, opening });
	});
	p.each("inventory_stocklocationinventory", (r) => {
		lookup(catalog, r.material_id, "material");
	});
	const salePlaces = new Map<string, string>();
	for (const r of [
		...p.source.data.order_orderline,
		...p.source.data.mobile_assignedordermaterial,
	]) {
		const id = r.location_relation_inventory_id || r.location_id;
		if (r.mutation_simple_id && id) salePlaces.set(r.mutation_simple_id, id);
	}
	const mutations = new Map<string, string>();
	const attached = new Set<string>();
	const positions = new Map<number, number>();
	for (const table of ["order_orderline", "mobile_assignedordermaterial"] as const)
		p.each(table, (r) => {
			const mobile = table === "mobile_assignedordermaterial";
			const job = lookup(jobs, mobile ? assignment(r).order_id : r.order_id, "order");
			const key = table + ":" + r.id;
			let other = "";
			const unit = r.equipment_id ? lookup(equipped, r.equipment_id, "unit") : null;
			if (unit && unit.customer !== job.customer) {
				// Since the order the unit moved to another customer, whose unit the order can't show.
				other = unit.name;
				p.review.push(key + " unit belongs to another customer now, kept as a note");
			} else if (unit) {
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
			const sourcePlace =
				r.location_relation_inventory_id ||
				r.location_id ||
				salePlaces.get(r.mutation_simple_id) ||
				"";
			const locationId = place(sourcePlace);
			const amount = hundredths(r.amount);
			if (material) lookup(catalog, material, "material");
			if (r.price_selling) unitPrice(r, "price_selling");
			const note = [
				other,
				r.product,
				r.location,
				r.remarks,
				r.material_name,
				r.material_identifier,
				!material && Number(r.amount) && r.amount,
				!material && Number(r.price_selling) && r.price_selling,
			]
				.filter(Boolean)
				.join(" · ");
			if (note) p.put("order_note", key, { order_id: job.id, text: note, created_at: job.created });
			if (!material || !amount) {
				if (!note && !r.equipment_id)
					p.skip(!material ? "no material" : "zero quantity", key + " no material movement");
				if (!r.equipment_id || (r.price_selling && unitPrice(r, "price_selling")))
					p.review.push(key + " no billable material, check free line and price");
				return;
			}
			const part = lookup(catalog, material, "material");
			if (mobile) p.review.push(key + " uses catalog price, verify against planned lines");
			if (amount < 0) throw Error("invalid material quantity");
			if (part.unit === "pcs" && amount % 100)
				p.review.push(key + " counts a part of a piece, check the material's unit");
			if (r.mutation_simple_id) {
				const signature = [job.id, part.id, amount, locationId].join("/");
				const prior = mutations.get(r.mutation_simple_id);
				if (prior) {
					if (prior !== signature) throw Error("stock mutation disagrees between lines");
					p.skip("shared sale", key + " shared sale already counted");
					return;
				}
				mutations.set(r.mutation_simple_id, signature);
			}
			const lineId = p.id("order_line", key, {
				order_id: job.id,
				material_id: part.id,
				quantity: amount / 100,
				unit_price: r.price_selling ? unitPrice(r, "price_selling") : part.price,
			});
			if (locationId)
				p.put("order_line_location", key, { line_id: lineId, location_id: locationId });
			if (holdsStock(job.status)) {
				const bin = locationId ? sourcePlace : "";
				part.opening.set(bin, (part.opening.get(bin) ?? 0) + amount);
				const movement = p.id("stock_movement", key, {
					material_id: part.id,
					order_id: job.id,
					order_number: job.number,
					quantity: -amount / 100,
					kind: "consumption",
					created_at: job.created,
				});
				if (locationId)
					p.put("stock_movement_location", key, { movement_id: movement, location_id: locationId });
			}
		});
	// The exported snapshot is the closing balance, after all historical consumption.
	p.each("inventory_material", (row) => {
		const key = row.id;
		const part = catalog.get(key);
		if (!part) return;
		for (const balance of balances.get(key) ?? []) p.include(balance);
		for (const [bin, amount] of part.opening) {
			if (!Number.isSafeInteger(amount)) throw Error("stock exceeds precision");
			const identity = "opening:" + key + (bin ? ":" + bin : "");
			const movement = p.id("stock_movement", identity, {
				material_id: part.id,
				quantity: amount / 100,
				kind: "opening_balance",
				created_at: 0,
			});
			if (bin)
				p.put("stock_movement_location", identity, {
					movement_id: movement,
					location_id: place(bin),
				});
		}
	});
	return { catalog, places };
}
