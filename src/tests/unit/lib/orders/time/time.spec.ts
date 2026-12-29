import { describe, expect, test } from "vite-plus/test";

import {
	hoursOf,
	labourBasis,
	minutesBetween,
	previewLabour,
	sharedRide,
	suggestEntry,
	timeTotals,
} from "#lib/orders/time/time.ts";

test("a passenger can pick one colleague’s outbound trip for this day only", () => {
	const day = Temporal.PlainDate.from("2026-12-29");
	const driver = { day, changeable: false, travelToMinutes: 20, distanceTo: 14 };
	const yesterday = { ...driver, day: day.subtract({ days: 1 }) };
	const ride = (entries: (typeof driver)[]) => sharedRide(entries, day.toString());
	expect(ride([yesterday, driver])).toBe(driver);
	expect(ride([driver, { ...driver, distanceTo: 0 }])).toBe(driver);
	expect(ride([yesterday])).toBeUndefined();
	expect(ride([driver, { ...driver, distanceTo: 16 }])).toBeUndefined();
	expect(ride([driver, { ...driver, changeable: true }])).toBeUndefined();
	expect(ride([{ ...driver, distanceTo: 0 }])).toBeUndefined();
});

test("travel leaves entered labour intact, and the first work entry previews the whole replacement", () => {
	const trip = { workMinutes: 0, extraMinutes: 0, correctionMinutes: 0 };
	const typed = labourBasis(41.5, [trip]);
	expect(typed).toMatchObject({ minutes: 2490, typed: true });
	expect(previewLabour(typed, undefined, trip)).toEqual({ minutes: 2490, replacement: false });
	expect(previewLabour(typed, trip, { ...trip, workMinutes: 2 })).toEqual({
		minutes: 2,
		replacement: true,
	});
	const colleague = { ...trip, workMinutes: 90 };
	const mine = { ...trip, workMinutes: 60, extraMinutes: 30, correctionMinutes: -15 };
	const crew = labourBasis(2.75, [colleague, mine]);
	expect(previewLabour(crew, mine, { ...mine, workMinutes: 45 }).minutes).toBe(150);
	expect(previewLabour(crew, mine, undefined).minutes).toBe(90);
	expect(previewLabour(labourBasis(1.5, [colleague]), colleague, undefined).minutes).toBe(0);
});

const at = (time: string) => Temporal.Instant.from(`2026-12-24T${time}:00+01:00`);
const suggest = (
	visit: { departedAt?: string; startedAt?: string; completedAt?: string },
	entries: { day: Temporal.PlainDate; workEnd: string | null; changeable?: boolean }[] = [],
) =>
	suggestEntry(
		{
			departedAt: visit.departedAt ? at(visit.departedAt) : null,
			startedAt: visit.startedAt ? at(visit.startedAt) : null,
			completedAt: visit.completedAt ? at(visit.completedAt) : null,
		},
		entries,
		at("11:58"),
		"Europe/Amsterdam",
	);

test("an end before the start is the next day's", () => {
	expect(minutesBetween("08:00", "10:30")).toBe(150);
	expect(minutesBetween("22:30", "01:00")).toBe(150);
});

test("entries add up to payable time, travel and distance", () => {
	const entry = {
		workMinutes: 120,
		extraMinutes: 30,
		correctionMinutes: -10,
		travelToMinutes: 20,
		travelBackMinutes: 25,
		distanceTo: 12,
		distanceBack: 13,
	};
	expect(timeTotals([entry, entry])).toEqual({ payable: 280, travel: 90, distance: 50 });
	expect(hoursOf(140)).toBe(2.33);
});

describe("a new entry", () => {
	const day = Temporal.PlainDate.from("2026-12-24");

	test("starts with the visit so far, to five minutes", () => {
		expect(suggest({ departedAt: "09:32", startedAt: "10:03" })).toEqual({
			day,
			workStart: "10:05",
			workEnd: "12:00",
			travelToMinutes: 30,
			travelBackMinutes: 30,
		});
	});

	test("ends when the job was completed", () => {
		expect(suggest({ startedAt: "10:03", completedAt: "11:20" })).toMatchObject({
			workEnd: "11:20",
		});
	});

	test("goes on where today's last entry ended", () => {
		expect(
			suggest({ departedAt: "07:40", startedAt: "08:00" }, [{ day, workEnd: "10:15" }]),
		).toMatchObject({
			workStart: "10:15",
			workEnd: "",
			travelToMinutes: 0,
			travelBackMinutes: 0,
		});
	});

	test("another engineer's entry does not move the start of my visit", () => {
		expect(
			suggest({ startedAt: "08:00" }, [{ day, workEnd: "10:00", changeable: false }]),
		).toMatchObject({ workStart: "08:00", workEnd: "12:00" });
	});
	test("is empty for a job started another day", () => {
		expect(
			suggestEntry(
				{ departedAt: null, startedAt: at("10:00").subtract({ hours: 48 }), completedAt: null },
				[],
				at("11:58"),
				"Europe/Amsterdam",
			),
		).toMatchObject({ workStart: "", workEnd: "" });
	});
});

test("the first entry assumes a round trip even when the next destination is unknown", () => {
	const atlas = suggest({ departedAt: "08:00", startedAt: "08:20", completedAt: "09:50" });
	const bosch = suggest({ departedAt: "09:50", startedAt: "10:15", completedAt: "14:15" });
	// The form mirrors distance while typing, covered in portal.test.ts.
	const mirrored = (entry: typeof atlas, distanceTo: number, pause = 0) => ({
		...entry,
		workMinutes: minutesBetween(entry.workStart, entry.workEnd) - pause,
		extraMinutes: 0,
		correctionMinutes: 0,
		distanceTo,
		distanceBack: distanceTo,
	});
	const roundTrip = mirrored(atlas, 14);
	expect(timeTotals([roundTrip])).toEqual({ payable: 90, travel: 40, distance: 28 });
	expect(timeTotals([roundTrip, mirrored(bosch, 18, 30)])).toEqual({
		payable: 300,
		travel: 90,
		distance: 64,
	});
});
