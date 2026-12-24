/**
 * Where the tenant's stock is: the warehouse, and the places it keeps besides it
 * (`stock_location`, an engineer's van). A material's stock at a place is the sum of its movements
 * there; the warehouse has the rest of `material.stock`.
 */
import { and, asc, eq, isNull, or, type SQL, sql } from "drizzle-orm";

import { editVersion } from "#lib/server/activity/version.ts";
import {
	engineersOwn,
	idInTenant,
	inTenant,
	sameTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { engineer } from "#lib/server/db/schema.ts";
import { nameTaken, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import { saveAndLog } from "#lib/server/save.ts";

import type { PlaceInput } from "../form/place-schema.ts";
import { roundQuantity } from "../model.ts";
import { movementLocation, stockLocation, stockMovement } from "./schema.ts";

/** Joins a movement to its place, if it has one. */
export const atLocation = () =>
	and(
		eq(movementLocation.movementId, stockMovement.id),
		sameTenant(movementLocation, stockMovement),
	);

/** What each place besides the warehouse has of the materials `where` keeps (all, without). */
export async function stockByPlace(runner: Runner, where?: SQL) {
	const rows = await runner
		.select({
			materialId: stockMovement.materialId,
			locationId: movementLocation.locationId,
			quantity: sql<number>`sum(${stockMovement.quantity})`.mapWith(Number),
		})
		.from(movementLocation)
		.innerJoin(...tenantJoin(stockMovement, movementLocation.movementId))
		.where(and(inTenant(movementLocation), where))
		.groupBy(stockMovement.materialId, movementLocation.locationId);
	return rows.map((row) => ({ ...row, quantity: roundQuantity(row.quantity) }));
}

/** How much of a material there is at a place (the warehouse if none). */
export async function stockAt(
	runner: Runner,
	material: { id: number; stock: number },
	locationId: number | null,
) {
	const placed = await stockByPlace(runner, eq(stockMovement.materialId, material.id));
	if (locationId) return placed.find((row) => row.locationId === locationId)?.quantity ?? 0;
	return roundQuantity(material.stock - placed.reduce((sum, row) => sum + row.quantity, 0));
}

/** The tenant's places besides the warehouse, by name, with whose they are. */
export const places = (where?: SQL, runner: Runner = db) =>
	runner
		.select({
			version: editVersion("stock_location", stockLocation.id),
			id: stockLocation.id,
			name: stockLocation.name,
			active: stockLocation.active,
			engineerId: stockLocation.engineerId,
			engineer: engineer.name,
		})
		.from(stockLocation)
		.leftJoin(...tenantJoin(engineer, stockLocation.engineerId))
		.where(and(inTenant(stockLocation), where))
		.orderBy(asc(stockLocation.name));

/** The places the signed-in engineer takes from besides the warehouse: their van, and shared ones. */
export const theirPlaces = async (runner: Runner = db) =>
	places(
		and(
			eq(stockLocation.active, true),
			or(isNull(stockLocation.engineerId), await engineersOwn(stockLocation.engineerId)),
		),
		runner,
	);

/** The tenant's place `id`, or a 404. */
export const findPlace = async (runner: Runner, id: number) =>
	orNotFound(
		await runner.select().from(stockLocation).where(idInTenant(stockLocation, id)),
		m.materials_place_not_found(),
	);

/** Refuses a place where no stock goes any more. */
export async function usablePlace(runner: Runner, id: number | null) {
	if (id && !(await findPlace(runner, id)).active) throw new Refused(m.materials_place_closed());
}

/** Adds a place, or changes the tenant's place `id`; one that still has stock stays open. */
export function savePlace({ id, version, ...input }: PlaceInput) {
	return db.transaction(async (tx: Transaction) => {
		const before = id ? await findPlace(tx, id) : undefined;
		const taken = await nameTaken(tx, stockLocation, input.name, { except: id ?? undefined });
		if (taken) {
			throw new Refused({
				path: ["name"],
				message: m.materials_place_name_taken({ name: taken.name }),
			});
		}
		if (input.engineerId) {
			orNotFound(
				await tx
					.select({ id: engineer.id })
					.from(engineer)
					.where(idInTenant(engineer, input.engineerId)),
				m.engineers_not_found(),
			);
		}
		if (before?.active && !input.active) {
			const left = await stockByPlace(tx, eq(movementLocation.locationId, before.id));
			if (left.some(({ quantity }) => quantity > 0)) {
				throw new Refused({ path: ["active"], message: m.materials_place_has_stock() });
			}
		}
		await saveAndLog(tx, stockLocation, {
			before,
			version,
			values: input,
			type: "stock_location",
			label: input.name,
		});
	});
}
