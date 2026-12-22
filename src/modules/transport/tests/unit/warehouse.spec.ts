import { describe, expect, test } from "vite-plus/test";

import {
	pick,
	putAway,
	receive,
	zoneOccupancy,
	type PalletState,
} from "#modules/transport/warehouse.ts";

const pallet = (extra: Partial<PalletState> = {}): PalletState => ({
	id: 1,
	barcode: "008712344401951",
	status: "announced",
	dock: null,
	locationId: null,
	...extra,
});

describe("the scan rules", () => {
	test("receive: an announced pallet goes to the dock", () => {
		expect(receive(pallet(), "Dock 3")).toEqual({
			status: "received",
			dock: "Dock 3",
			locationId: null,
		});
	});

	test("receive refuses an unknown pallet and one already received", () => {
		expect(receive(undefined, "Dock 3")).toEqual({ reason: "unknown_pallet" });
		expect(receive(pallet({ status: "received", dock: "Dock 1" }), "Dock 3")).toEqual({
			reason: "wrong_status",
			status: "received",
			expected: "announced",
		});
	});

	test("putaway: a received pallet leaves its dock for a free location", () => {
		const received = pallet({ status: "received", dock: "Dock 3" });
		expect(putAway(received, { id: 7, code: "B-03-07", palletId: null })).toEqual({
			status: "stored",
			dock: null,
			locationId: 7,
		});
	});

	test("putaway refuses a taken location, an unknown one, and a pallet not received", () => {
		const received = pallet({ status: "received", dock: "Dock 3" });
		expect(putAway(received, { id: 7, code: "B-03-07", palletId: 99 })).toEqual({
			reason: "location_taken",
			code: "B-03-07",
		});
		expect(putAway(received, undefined)).toEqual({ reason: "unknown_location" });
		expect(putAway(pallet(), { id: 7, code: "B-03-07", palletId: null })).toEqual({
			reason: "wrong_status",
			status: "announced",
			expected: "received",
		});
	});

	test("pick: a stored pallet leaves its location; nothing else can be picked", () => {
		expect(pick(pallet({ status: "stored", locationId: 7 }))).toEqual({
			status: "picked",
			dock: null,
			locationId: null,
		});
		expect(pick(pallet({ status: "picked" }))).toEqual({
			reason: "wrong_status",
			status: "picked",
			expected: "stored",
		});
	});

	test("a pallet is in one place after every move: a dock or a location, never both", () => {
		const moves = [
			receive(pallet(), "Dock 1"),
			putAway(pallet({ status: "received", dock: "Dock 1" }), {
				id: 1,
				code: "A-01-01",
				palletId: null,
			}),
			pick(pallet({ status: "stored", locationId: 1 })),
		];
		for (const move of moves) {
			expect("reason" in move).toBe(false);
			if (!("reason" in move)) expect(move.dock !== null && move.locationId !== null).toBe(false);
		}
	});
});

test("zoneOccupancy counts each zone's locations and those taken", () => {
	expect(
		zoneOccupancy([
			{ zone: "B", palletId: null },
			{ zone: "A", palletId: 1 },
			{ zone: "A", palletId: null },
		]),
	).toEqual([
		{ zone: "A", total: 2, taken: 1 },
		{ zone: "B", total: 1, taken: 0 },
	]);
});
