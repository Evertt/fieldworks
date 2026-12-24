import { invalid } from "@sveltejs/kit";
import { and, asc, eq } from "drizzle-orm";
import * as v from "valibot";

import { fieldActions } from "#lib/orders/index.ts";
import { findEngineerOrder } from "#lib/orders/server/index.ts";
import { id } from "#lib/schema.ts";
import { visibleOrNone } from "#lib/server/access/index.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";

import { orderLines } from "../form/order-lines-schema.ts";
import { forEngineers } from "../remote-functions.ts";
import { checkLines, ofLine, saveLines } from "../server/lines.ts";
import { stockByPlace, theirPlaces } from "../server/places.ts";
import { lineLocation, material, orderLine, stockLocation } from "../server/schema.ts";
import { stockChanges, OrderStockShortage } from "../server/stock.ts";

/**
 * The materials used on one of the engineer's orders (by its number), and whether they can change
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
	return { orderId: found.id, canChange: fieldActions(found.status).work, lines };
});

/** The materials an engineer can use on a job, by name. */
export const getUsableMaterials = forEngineers.query(async () => {
	return db
		.select({ id: material.id, sku: material.sku, name: material.name, unit: material.unit })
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
	v.object({ id: id(), lines: orderLines() }),
	async (input, issue) => {
		await db
			.transaction(async (tx) => {
				const found = await findEngineerOrder(tx, { id: input.id }, "work");
				const problems = await checkLines(input.lines, tx);
				if (problems.length)
					invalid(...problems.map((p) => issue.lines[p.line][p.field](p.message)));
				const own = new Set((await theirPlaces(tx)).map((p) => p.id));
				// A colleague's van stays on the line they took from it, but it's not theirs to take from.
				const had = await tx
					.select({
						locationId: lineLocation.locationId,
						materialId: orderLine.materialId,
						quantity: orderLine.quantity,
					})
					.from(orderLine)
					.innerJoin(lineLocation, ofLine())
					.where(and(eq(orderLine.orderId, found.id), inTenant(orderLine)));
				for (const change of stockChanges(had, input.lines)) {
					if (change.quantity <= 0 || !change.locationId || own.has(change.locationId)) continue;
					const line = input.lines.findLastIndex(
						(l) => l.materialId === change.materialId && l.locationId === change.locationId,
					);
					invalid(issue.lines[line].locationId(m.materials_place_not_found()));
				}
				await saveLines(tx, found, found.status, input.lines);
			})
			.catch((error) => {
				if (!(error instanceof OrderStockShortage)) throw error;
				const line = input.lines.findLastIndex(
					(line) => line.materialId === error.materialId && line.locationId === error.locationId,
				);
				invalid(issue.lines[line].quantity(error.message));
			});
	},
);
