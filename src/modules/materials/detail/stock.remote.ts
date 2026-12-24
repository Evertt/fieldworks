import { invalid } from "@sveltejs/kit";
import * as v from "valibot";

import { id } from "#lib/schema.ts";
import { recordActivity, type Subject } from "#lib/server/activity/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { orNotFound } from "#lib/server/records.ts";

import { countFields, moveFields, receiveFields } from "../form/material-schema.ts";
import { fitsUnit, roundQuantity } from "../model.ts";
import { form } from "../remote-functions.ts";
import { findMaterial } from "../server/materials.ts";
import { stockAt, usablePlace } from "../server/places.ts";
import { material } from "../server/schema.ts";
import { moveStock, StockShortage, transferStock } from "../server/stock.ts";

/** Adds received stock (e.g. a delivery) to a material, at one of its places. */
export const receiveStock = form(
	v.object({ id: id(), ...receiveFields }),
	async ({ id, quantity, note, locationId }, issue) => {
		const existing = orNotFound(await findMaterial(id), m.materials_not_found());
		if (!fitsUnit(quantity, existing.unit)) invalid(issue.quantity(m.materials_whole_pieces()));

		await db.transaction(async (tx) => {
			await usablePlace(tx, locationId);
			const received = { materialId: id, quantity, kind: "receipt" as const, note, locationId };
			const { stock } = await moveStock(tx, received);
			const subject: Subject = { type: "material", id, label: existing.sku };
			const before = { stock: roundQuantity(stock - quantity) };
			await recordActivity(tx, {
				action: "stock_received",
				subject,
				before,
				after: { stock },
				note,
			});
		});
	},
);

/**
 * Sets a material's stock at one of its places to what was counted there, recording the difference
 * as an adjustment.
 */
export const countStock = form(
	v.object({ id: id(), ...countFields }),
	async ({ id, counted, note, locationId }, issue) => {
		const existing = orNotFound(await findMaterial(id), m.materials_not_found());
		if (!fitsUnit(counted, existing.unit)) invalid(issue.counted(m.materials_whole_pieces()));

		await db.transaction(async (tx) => {
			await usablePlace(tx, locationId);
			// The difference with the stock as it is now, inside the transaction, so that the stock
			// ends up as counted even if it changed since the form was opened.
			const [current] = await tx
				.select({ id: material.id, stock: material.stock })
				.from(material)
				.where(idInTenant(material, id));
			const difference = roundQuantity(counted - (await stockAt(tx, current, locationId)));
			if (!difference) invalid(issue.counted(m.materials_count_unchanged()));
			const { stock } = await moveStock(tx, {
				materialId: id,
				quantity: difference,
				kind: "adjustment",
				note,
				locationId,
			});
			const subject: Subject = { type: "material", id, label: existing.sku };
			const [before, after] = [{ stock: current.stock }, { stock }];
			await recordActivity(tx, { action: "stock_adjusted", subject, before, after, note });
		});
	},
);

/** Moves stock of a material from one of its places to another. */
export const relocateStock = form(
	v.object({ id: id(), ...moveFields }),
	async ({ id, from, to, quantity, note }, issue) => {
		const existing = orNotFound(await findMaterial(id), m.materials_not_found());
		if (!fitsUnit(quantity, existing.unit)) invalid(issue.quantity(m.materials_whole_pieces()));
		if (from === to) invalid(issue.to(m.materials_move_same()));

		await db
			.transaction(async (tx) => {
				// Out of a place that's closed is fine; into it isn't.
				await usablePlace(tx, to);
				await transferStock(tx, { materialId: id, from, to, quantity, note });
				const subject: Subject = { type: "material", id, label: existing.sku };
				await recordActivity(tx, { action: "stock_moved", subject, note });
			})
			.catch((error) => {
				if (!(error instanceof StockShortage)) throw error;
				invalid(issue.quantity(error.message));
			});
	},
);
