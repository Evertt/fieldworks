import { and, gt } from "drizzle-orm";

import { findEngineerOrder, listedUnitsOf } from "#lib/orders/server/index.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { collect } from "#lib/server/extensions.ts";

import { rejectedPoints, suggestedParts } from "../api/extensions.ts";
import { roundQuantity } from "../model.ts";
import { stockByPlace, theirPlaces } from "./places.ts";
import { material, stockMovement } from "./schema.ts";

/** A few shortcuts for this job. A link can outlive its article or point at stock in another van. */
export async function fieldSuggestions(orderId: number) {
	await findEngineerOrder(db, { id: orderId }, "work");
	const units = (await listedUnitsOf([orderId])).get(orderId) ?? [];
	if (!units.length) return [];
	const singleUnit = units.length === 1 ? units[0].id : undefined;
	const points = (await collect(rejectedPoints, { orderId })).flat();
	const parts = (await collect(suggestedParts, { singleUnit, points })).flat();
	const ids = [...new Set(parts.map((part) => part.materialId))];
	if (!ids.length) return [];

	const items = await db
		.select({ id: material.id, stock: material.stock })
		.from(material)
		.where(and(await visibleOrNone("material"), inList(material.id, ids), gt(material.stock, 0)));
	if (!items.length) return [];
	const available = new Map(items.map(({ id, stock }) => [id, stock]));
	const places = new Map((await theirPlaces()).map((place) => [place.id, place]));
	const van = new Set<number>();
	const placed = await stockByPlace(db, inList(stockMovement.materialId, ids));
	for (const { materialId, locationId, quantity } of placed) {
		if (places.get(locationId)?.engineerId && quantity > 0) van.add(materialId);
		const stock = available.get(materialId);
		if (stock !== undefined && !places.has(locationId)) available.set(materialId, stock - quantity);
	}
	// A van item wins among equally specific links, never over the matching component.
	const priority = { component: 0, repair: 1, unit: 2 };
	const ranked = parts.toSorted(
		(a, b) =>
			priority[a.source] - priority[b.source] ||
			Number(van.has(b.materialId)) - Number(van.has(a.materialId)),
	);
	const suggestions: { id: number; serial: string | null }[] = [];
	for (const { equipmentId, materialId } of ranked) {
		if (roundQuantity(available.get(materialId) ?? 0) <= 0) continue;
		const unit = units.find(({ id }) => id === equipmentId);
		if (!unit) continue;
		suggestions.push({ id: materialId, serial: singleUnit ? null : unit.serialNumber });
		available.delete(materialId);
		if (suggestions.length === 3) break;
	}
	return suggestions;
}

/** Stock may arrive before the next visit. Only the catalogue and the links matter here. */
export async function partsToBring({
	runner,
	unitId,
	templateItemId,
}: {
	runner: Runner;
	unitId: number;
	templateItemId?: number | null;
}) {
	const links = (
		await collect(suggestedParts, {
			runner,
			singleUnit: templateItemId ? undefined : unitId,
			points: templateItemId ? [{ equipmentId: unitId, templateItemId }] : [],
		})
	).flat();
	const ids = [
		...new Set(links.filter((link) => link.equipmentId === unitId).map((link) => link.materialId)),
	];
	if (!ids.length) return [];
	return runner
		.select({ id: material.id, sku: material.sku, name: material.name })
		.from(material)
		.where(and(await visibleOrNone("material"), inList(material.id, ids)))
		.orderBy(material.name, material.sku);
}
