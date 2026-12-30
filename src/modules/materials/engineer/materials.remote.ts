import { and, asc, eq } from "drizzle-orm";
import * as v from "valibot";

import { fieldActions } from "#lib/orders/index.ts";
import { findEngineerOrder } from "#lib/orders/server/index.ts";
import { id, recordId } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";

import { orderLines } from "../form/order-lines-schema.ts";
import { forEngineers } from "../remote-functions.ts";
import { saveFieldLines } from "../server/field-lines.ts";
import { ofLine } from "../server/lines.ts";
import { loosePartsOn } from "../server/loose-parts.ts";
import { stockByPlace, theirPlaces } from "../server/places.ts";
import { lineLocation, material, orderLine, stockLocation } from "../server/schema.ts";
import { fieldSuggestions } from "../server/suggestions.ts";

/** Asked when the picker opens, so a newly rejected point counts immediately. */
export const getSuggestedMaterials = forEngineers.query(recordId(), fieldSuggestions);

/**
 * The materials used on one of the engineer's orders (by its number), the parts that aren't in the
 * catalogue (`loose`), and whether they can change
 * them (while it's in progress); a 404 for anyone else's.
 */
export const getFieldMaterials = forEngineers.query(v.string(), async (number) => {
	const found = await findEngineerOrder(db, { number });
	const lines = await db
		.select({
			id: orderLine.id,
			materialId: orderLine.materialId,
			quantity: orderLine.quantity,
			name: material.name,
			unit: material.unit,
			locationId: lineLocation.locationId,
			place: stockLocation.name,
		})
		.from(orderLine)
		.leftJoin(lineLocation, ofLine())
		.leftJoin(...tenantJoin(stockLocation, lineLocation.locationId))
		.innerJoin(...tenantJoin(material, orderLine.materialId))
		.where(and(eq(orderLine.orderId, found.id), inTenant(orderLine)))
		.orderBy(asc(orderLine.id));
	// What the office asks for them isn't the engineer's to see.
	const loose = (await loosePartsOn(found.id)).map(({ unitPrice: _price, ...part }) => part);
	return { orderId: found.id, canChange: fieldActions(found.status).work, lines, loose };
});

/** Refresh on the server after a lost save response. The POST cannot be served from
 * the phone's cached GETs. No lines are submitted or stock moved. */
export const checkFieldMaterials = forEngineers.command(id(), async (orderId) => {
	const found = await findEngineerOrder(db, { id: orderId });
	await Promise.all([getFieldMaterials(found.number).refresh(), getMyPlaces().refresh()]);
});

/** The materials an engineer can use on a job, by name. */
export const getUsableMaterials = forEngineers.query(async () => {
	return db
		.select({
			id: material.id,
			sku: material.sku,
			supplierCode: material.supplierCode,
			name: material.name,
			unit: material.unit,
		})
		.from(material)
		.where(await visibleOrNone("material"))
		.orderBy(asc(material.name));
});

/**
 * Where the signed-in engineer takes materials from besides the warehouse (their van first), with
 * what's there of each: `stock` by material id.
 */
export const getMyPlaces = forEngineers.query(async () => {
	const own = await theirPlaces();
	const placed = own.length ? await stockByPlace(db) : [];
	return own
		.map(({ id, name, engineerId }) => ({
			id,
			name,
			theirs: engineerId !== null,
			stock: placed
				.filter((row) => row.locationId === id && row.quantity > 0)
				.map(({ materialId, quantity }) => ({ materialId, quantity })),
		}))
		.toSorted((a, b) => Number(b.theirs) - Number(a.theirs));
});

/**
 * Replaces the materials used on a job under way, through the same code as the office's order
 * form: they take or return stock, and more than there is in stock is refused on the line.
 */
export const saveFieldMaterials = forEngineers.form(
	// Installed apps can still send the original form.
	v.object({ id: id(), lines: orderLines(), baseline: v.optional(v.string()) }),
	async (input) => saveFieldLines(input),
);
