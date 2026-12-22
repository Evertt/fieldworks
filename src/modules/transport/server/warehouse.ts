/**
 * The warehouse: its state (pallets announced, waiting to be put away, to pick; stock by zone; the
 * scan log) and its scans. A scan is checked by the pure rules (`../warehouse.ts`) and applied in
 * one transaction with its log entry, so a pallet is never in two places; a refused scan is kept in
 * the scan log (its own transaction) and refused with why.
 */
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";

import { currentDay, startOfDay } from "#lib/dates.ts";
import { m } from "#lib/paraglide/messages.js";
import { recordActivity } from "#lib/server/activity/index.ts";
import {
	currentTenant,
	currentUser,
	idInTenant,
	inTenant,
	sameTenant,
	tenantJoin,
} from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { customer } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

import { transportLabels } from "../labels.ts";
import type { WarehouseStep } from "../model.ts";
import {
	isRefusal,
	type LocationState,
	type Move,
	type PalletState,
	pick,
	putAway,
	receive,
	type ScanRefusal,
	zoneOccupancy,
} from "../warehouse.ts";
import { transportLocation, transportPallet, transportScan, transportTrip } from "./schema.ts";

const palletColumns = {
	id: transportPallet.id,
	barcode: transportPallet.barcode,
	customer: customer.name,
	condition: transportPallet.condition,
	weightKg: transportPallet.weightKg,
	colli: transportPallet.colli,
	status: transportPallet.status,
	dock: transportPallet.dock,
	location: transportLocation.code,
};

const pallets = () =>
	db
		.select(palletColumns)
		.from(transportPallet)
		.innerJoin(...tenantJoin(customer, transportPallet.customerId))
		.leftJoin(...tenantJoin(transportLocation, transportPallet.locationId));

/** Everything the warehouse page shows. */
export async function warehouseState() {
	const today = currentDay();
	const [announced, received, locations, stock, scans, pickCustomers] = await Promise.all([
		pallets()
			.where(and(inTenant(transportPallet), eq(transportPallet.status, "announced")))
			.orderBy(asc(transportPallet.barcode)),
		pallets()
			.where(and(inTenant(transportPallet), eq(transportPallet.status, "received")))
			.orderBy(asc(transportPallet.barcode)),
		db
			.select({
				zone: transportLocation.zone,
				palletId: transportPallet.id,
			})
			.from(transportLocation)
			.leftJoin(
				transportPallet,
				and(
					sameTenant(transportPallet, transportLocation),
					eq(transportPallet.locationId, transportLocation.id),
				),
			)
			.where(inTenant(transportLocation)),
		pallets()
			.where(and(inTenant(transportPallet), eq(transportPallet.status, "stored")))
			.orderBy(asc(transportLocation.code)),
		db
			.select({
				id: transportScan.id,
				at: transportScan.at,
				userName: transportScan.userName,
				barcode: transportScan.barcode,
				from: transportScan.from,
				to: transportScan.to,
				outcome: transportScan.outcome,
				message: transportScan.message,
			})
			.from(transportScan)
			.where(inTenant(transportScan))
			.orderBy(desc(transportScan.id))
			.limit(12),
		// The customers with a trip today that hasn't left: their stored pallets are to pick.
		db
			.selectDistinct({ customerId: transportTrip.customerId })
			.from(transportTrip)
			.where(
				and(
					inTenant(transportTrip),
					eq(transportTrip.status, "planned"),
					gte(transportTrip.startsAt, startOfDay(today)),
					lt(transportTrip.startsAt, startOfDay(today.add({ days: 1 }))),
				),
			),
	]);
	const picking = pickCustomers.length
		? await pallets()
				.where(
					and(
						inTenant(transportPallet),
						eq(transportPallet.status, "stored"),
						sql`${transportPallet.customerId} in ${db
							.select({ id: transportTrip.customerId })
							.from(transportTrip)
							.where(
								and(
									inTenant(transportTrip),
									eq(transportTrip.status, "planned"),
									gte(transportTrip.startsAt, startOfDay(today)),
									lt(transportTrip.startsAt, startOfDay(today.add({ days: 1 }))),
								),
							)}`,
					),
				)
				.orderBy(asc(transportLocation.code))
				.limit(4)
		: [];
	const zones = zoneOccupancy(locations);
	const free = locations.filter((location) => location.palletId === null).length;
	return {
		announced,
		received,
		picking,
		stock,
		scans,
		zones,
		figures: {
			announced: announced.length,
			received: received.length,
			picking: picking.length,
			free,
			locations: locations.length,
		},
	};
}

/** A refusal in words. */
function refusalText(refusal: ScanRefusal) {
	switch (refusal.reason) {
		case "unknown_pallet":
			return m.transport_scan_unknown_pallet();
		case "unknown_location":
			return m.transport_scan_unknown_location();
		case "location_taken":
			return m.transport_scan_location_taken({ location: refusal.code });
		case "wrong_status":
			return m.transport_scan_wrong_status({
				status: transportLabels.label("palletStatus", refusal.status),
				expected: transportLabels.label("palletStatus", refusal.expected),
			});
	}
}

async function logScan(
	tx: Transaction,
	entry: {
		barcode: string;
		from: string | null;
		to: string | null;
		ok: boolean;
		message: string | null;
	},
) {
	await tx.insert(transportScan).values({
		organizationId: currentTenant().organizationId,
		at: Temporal.Now.instant(),
		userName: currentUser().name,
		barcode: entry.barcode,
		from: entry.from,
		to: entry.to,
		outcome: entry.ok ? "ok" : "refused",
		message: entry.message,
	});
}

/** One scan of the step `step`: a pallet's barcode, with the dock (inbound) or location (putaway). */
export async function scan(input: {
	step: WarehouseStep;
	barcode: string;
	dock?: string;
	location?: string;
}) {
	const barcode = input.barcode.trim();
	const locationCode = input.location?.trim().toUpperCase();
	const refusal = await db.transaction(async (tx) => {
		const [pallet] = await tx
			.select({
				id: transportPallet.id,
				barcode: transportPallet.barcode,
				status: transportPallet.status,
				dock: transportPallet.dock,
				locationId: transportPallet.locationId,
				location: transportLocation.code,
			})
			.from(transportPallet)
			.leftJoin(...tenantJoin(transportLocation, transportPallet.locationId))
			.where(and(inTenant(transportPallet), eq(transportPallet.barcode, barcode)));
		let location: LocationState | undefined;
		if (input.step === "putaway" && locationCode) {
			const [found] = await tx
				.select({ id: transportLocation.id, code: transportLocation.code })
				.from(transportLocation)
				.where(and(inTenant(transportLocation), eq(transportLocation.code, locationCode)));
			if (found) {
				const [there] = await tx
					.select({ id: transportPallet.id })
					.from(transportPallet)
					.where(and(inTenant(transportPallet), eq(transportPallet.locationId, found.id)));
				location = { ...found, palletId: there?.id ?? null };
			}
		}
		const state: PalletState | undefined = pallet;
		const result: Move | ScanRefusal =
			input.step === "inbound"
				? receive(state, input.dock ?? "")
				: input.step === "putaway"
					? putAway(state, location)
					: pick(state);
		const from = pallet?.location ?? pallet?.dock ?? null;
		if (isRefusal(result)) return { result, from };

		await tx
			.update(transportPallet)
			.set({
				status: result.status,
				dock: result.dock,
				locationId: result.locationId,
				storedAt: result.status === "stored" ? Temporal.Now.instant() : undefined,
			})
			.where(idInTenant(transportPallet, pallet!.id));
		const to = result.locationId ? (location?.code ?? null) : result.dock;
		await logScan(tx, { barcode, from, to, ok: true, message: null });
		await recordActivity(tx, {
			action:
				input.step === "inbound"
					? "pallet_received"
					: input.step === "putaway"
						? "pallet_stored"
						: "pallet_picked",
			subject: { type: "transport_pallet", id: pallet!.id, label: barcode },
			before: { status: pallet!.status, dock: pallet!.dock, location: pallet!.location },
			after: { status: result.status, dock: result.dock, location: to },
		});
		return null;
	});
	if (refusal) {
		const message = refusalText(refusal.result);
		await db.transaction((tx) =>
			logScan(tx, {
				barcode,
				from: refusal.from,
				to: locationCode ?? input.dock ?? null,
				ok: false,
				message,
			}),
		);
		throw new Refused(message);
	}
}
