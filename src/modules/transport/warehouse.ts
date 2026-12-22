/**
 * The warehouse's scan rules, pure: what a scan may do to a pallet, given where everything is. A
 * pallet is in one place at a time (a dock, a location, or gone with a trip), a location holds one
 * pallet, and the steps go in their order: announced → received at a dock → stored at a location →
 * picked. The server applies a move only after these allow it, in one transaction
 * (`server/warehouse.ts`); the database's unique location index backs it up.
 */
import type { PalletStatus } from "./model.ts";

export interface PalletState {
	id: number;
	barcode: string;
	status: PalletStatus;
	dock: string | null;
	locationId: number | null;
}

export interface LocationState {
	id: number;
	code: string;
	/** The pallet stored there, if any. */
	palletId: number | null;
}

export type ScanRefusal =
	| { reason: "unknown_pallet" }
	| { reason: "unknown_location" }
	| { reason: "wrong_status"; status: PalletStatus; expected: PalletStatus }
	| { reason: "location_taken"; code: string };

/** What a scan changes: the pallet's new status and place. */
export interface Move {
	status: PalletStatus;
	dock: string | null;
	locationId: number | null;
}

/** Receiving a pallet at `dock`: only an announced pallet. */
export function receive(pallet: PalletState | undefined, dock: string): Move | ScanRefusal {
	if (!pallet) return { reason: "unknown_pallet" };
	if (pallet.status !== "announced") {
		return { reason: "wrong_status", status: pallet.status, expected: "announced" };
	}
	return { status: "received", dock, locationId: null };
}

/** Putting a received pallet away at a free `location`: it leaves its dock. */
export function putAway(
	pallet: PalletState | undefined,
	location: LocationState | undefined,
): Move | ScanRefusal {
	if (!pallet) return { reason: "unknown_pallet" };
	if (!location) return { reason: "unknown_location" };
	if (pallet.status !== "received") {
		return { reason: "wrong_status", status: pallet.status, expected: "received" };
	}
	if (location.palletId !== null && location.palletId !== pallet.id) {
		return { reason: "location_taken", code: location.code };
	}
	return { status: "stored", dock: null, locationId: location.id };
}

/** Picking a stored pallet: it leaves its location, which is free again. */
export function pick(pallet: PalletState | undefined): Move | ScanRefusal {
	if (!pallet) return { reason: "unknown_pallet" };
	if (pallet.status !== "stored") {
		return { reason: "wrong_status", status: pallet.status, expected: "stored" };
	}
	return { status: "picked", dock: null, locationId: null };
}

export const isRefusal = (result: Move | ScanRefusal): result is ScanRefusal => "reason" in result;

/** Each zone's locations and how many hold a pallet. */
export function zoneOccupancy(
	locations: readonly { zone: string; palletId: number | null }[],
): { zone: string; total: number; taken: number }[] {
	const byZone = new Map<string, { zone: string; total: number; taken: number }>();
	for (const location of locations) {
		const entry = byZone.get(location.zone) ?? { zone: location.zone, total: 0, taken: 0 };
		entry.total += 1;
		if (location.palletId !== null) entry.taken += 1;
		byZone.set(location.zone, entry);
	}
	return [...byZone.values()].sort((a, b) => a.zone.localeCompare(b.zone));
}
