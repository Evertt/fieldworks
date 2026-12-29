import * as devalue from "devalue";
import fc from "fast-check";
import { afterEach, expect, test, vi } from "vite-plus/test";

import {
	currentDay,
	dayOf,
	earlier,
	fromMomentSeconds,
	getTimeZone,
	isDay,
	isTimeZone,
	later,
	mondayOf,
	momentSeconds,
	monthGrid,
	overwriteGetTimeZone,
	runtimeTimeZone,
	startOfDay,
	temporalReducers,
	temporalRevivers,
} from "#lib/dates.ts";

test("the time zone is the runtime's until something else answers for it", () => {
	expect(getTimeZone()).toBe(runtimeTimeZone);
	overwriteGetTimeZone(() => "Pacific/Kiritimati");
	try {
		expect(getTimeZone()).toBe("Pacific/Kiritimati");
	} finally {
		overwriteGetTimeZone(() => runtimeTimeZone);
	}
});

test("a day as a date input is real or refused", () => {
	expect(isDay("2026-02-28")).toBe(true);
	expect(isDay("2028-02-29")).toBe(true);
	expect(isDay("2026-10-12T00:00")).toBe(false);
});

test.each([
	"+002026-10-12",
	"2026-02-30",
	"2027-02-29",
	"2026-13-01",
	"2026-1-14",
	"14-10-2026",
	"",
	20261014,
])("%j isn't a day", (text) => {
	expect(isDay(text)).toBe(false);
});

test("only time zones Intl knows are time zones", () => {
	expect(isTimeZone("Europe/Amsterdam")).toBe(true);
	expect(isTimeZone("Mars/Olympus")).toBe(false);
	expect(isTimeZone("")).toBe(false);
	expect(isTimeZone(42)).toBe(false);
});

test("days and moments go through devalue as themselves", () => {
	const value = {
		day: Temporal.PlainDate.from("2026-10-12"),
		moment: Temporal.Instant.from("2026-10-12T07:30:00Z"),
		nothing: null,
	};
	const text = devalue.stringify(value, temporalReducers);
	const back = devalue.parse(text, temporalRevivers) as typeof value;
	expect(back.day.equals(value.day)).toBe(true);
	expect(back.moment.equals(value.moment)).toBe(true);
	expect(back.nothing).toBeNull();
});

test("days and moments are kept as ISO text, and anything else is left to devalue", () => {
	const day = Temporal.PlainDate.from("2026-10-12");
	const moment = Temporal.Instant.from("2026-10-12T07:30:00Z");
	expect(temporalReducers.PlainDate(day)).toBe("2026-10-12");
	expect(temporalReducers.Instant(moment)).toBe("2026-10-12T07:30:00Z");
	expect(temporalReducers.PlainDate(moment)).toBe(false);
	expect(temporalReducers.Instant(day)).toBe(false);
});

test("the earlier and the later of two moments, whichever comes first", () => {
	const first = Temporal.Instant.from("2026-10-12T07:30:00Z");
	const second = first.add({ milliseconds: 1 });
	expect(earlier(first, second)).toBe(first);
	expect(earlier(second, first)).toBe(first);
	expect(later(first, second)).toBe(second);
	expect(later(second, first)).toBe(second);
});

test("a moment is kept in whole seconds, rounded down, also before 1970", () => {
	expect(momentSeconds(Temporal.Instant.from("1970-01-01T00:01:00.999Z"))).toBe(60);
	expect(momentSeconds(Temporal.Instant.from("1969-12-31T23:59:59.500Z"))).toBe(-1);
	expect(fromMomentSeconds(60).toString()).toBe("1970-01-01T00:01:00Z");
});

/** Runs `check` with `getTimeZone()` answering `zone`. */
function inZone(zone: string, check: () => void) {
	overwriteGetTimeZone(() => zone);
	try {
		check();
	} finally {
		overwriteGetTimeZone(() => runtimeTimeZone);
	}
}

afterEach(() => {
	vi.useRealTimers();
});

test("the current day is the user's, not UTC's", () => {
	// 22:30 on 12 October in Amsterdam (UTC+2) is already 13 October in Tokyo.
	vi.useFakeTimers({ now: Date.parse("2026-10-12T20:30:00Z") });
	inZone("Europe/Amsterdam", () => expect(currentDay().toString()).toBe("2026-10-12"));
	inZone("Asia/Tokyo", () => expect(currentDay().toString()).toBe("2026-10-13"));
	inZone("America/Los_Angeles", () => expect(currentDay().toString()).toBe("2026-10-12"));
});

test("the day of a moment is read in the user's zone", () => {
	const moment = Temporal.Instant.from("2026-10-12T22:30:00Z");
	inZone("UTC", () => expect(dayOf(moment).toString()).toBe("2026-10-12"));
	inZone("Europe/Amsterdam", () => expect(dayOf(moment).toString()).toBe("2026-10-13"));
	inZone("Pacific/Honolulu", () => expect(dayOf(moment).toString()).toBe("2026-10-12"));
});

const date = fc
	.integer({ min: 0, max: 14609 })
	.map((days) => Temporal.PlainDate.from("2000-01-01").add({ days }).toString());

test("a week's Monday is on or up to six days before the given day", () => {
	fc.assert(
		fc.property(date, (iso) => {
			const day = Temporal.PlainDate.from(iso);
			const start = mondayOf(day);
			expect(start.dayOfWeek).toBe(1);
			expect(day.since(start).days).toBeGreaterThanOrEqual(0);
			expect(day.since(start).days).toBeLessThan(7);
		}),
		{ examples: [["2026-10-05"], ["2026-10-11"], ["2027-01-01"]] },
	);
});

test("a month grid contains exactly the Monday-to-Sunday weeks that touch the month", () => {
	fc.assert(
		fc.property(date, (iso) => {
			const day = Temporal.PlainDate.from(iso);
			const { first, start, length, range } = monthGrid(day);
			const end = Temporal.PlainDate.from(range.to);
			const last = day.with({ day: day.daysInMonth });
			expect(first.equals(day.with({ day: 1 }))).toBe(true);
			expect(range.from).toBe(start.toString());
			expect(start.dayOfWeek).toBe(1);
			expect(end.dayOfWeek).toBe(7);
			expect(first.since(start).days).toBeGreaterThanOrEqual(0);
			expect(first.since(start).days).toBeLessThan(7);
			expect(end.since(last).days).toBeGreaterThanOrEqual(0);
			expect(end.since(last).days).toBeLessThan(7);
			expect(length).toBe(end.since(start).days + 1);
		}),
		// Four, five and six weeks, including leap day and a year boundary.
		{ examples: [["2027-02-10"], ["2028-02-29"], ["2026-08-31"], ["2027-01-01"]] },
	);
});

test("the local day changes exactly at its start, even across clock changes", () => {
	const zone = fc.constantFrom(
		"UTC",
		"Europe/Amsterdam",
		"America/Los_Angeles",
		"Asia/Kathmandu",
		"Australia/Lord_Howe",
	);
	fc.assert(
		fc.property(date, zone, (iso, name) => {
			inZone(name, () => {
				const day = Temporal.PlainDate.from(iso);
				const start = startOfDay(day);
				expect(dayOf(start).toString()).toBe(iso);
				expect(dayOf(start.subtract({ milliseconds: 1 })).toString()).toBe(
					day.subtract({ days: 1 }).toString(),
				);
			});
		}),
		{
			examples: [
				["2026-03-30", "Europe/Amsterdam"],
				["2026-10-26", "Europe/Amsterdam"],
				["2024-02-29", "Asia/Kathmandu"],
			],
		},
	);
});

test("a day starts at midnight in the user's zone", () => {
	const day = Temporal.PlainDate.from("2026-10-12");
	inZone("UTC", () => expect(startOfDay(day).toString()).toBe("2026-10-12T00:00:00Z"));
	inZone("Europe/Amsterdam", () => expect(startOfDay(day).toString()).toBe("2026-10-11T22:00:00Z"));
	inZone("Asia/Tokyo", () => expect(startOfDay(day).toString()).toBe("2026-10-11T15:00:00Z"));
});

test("a day's start follows the clock change, so a day is 25 hours long when the clocks go back", () => {
	inZone("Europe/Amsterdam", () => {
		// Summer time ends on 25 October 2026 at 03:00.
		const start = startOfDay(Temporal.PlainDate.from("2026-10-25"));
		const next = startOfDay(Temporal.PlainDate.from("2026-10-26"));
		expect(start.toString()).toBe("2026-10-24T22:00:00Z");
		expect(next.toString()).toBe("2026-10-25T23:00:00Z");
		expect(next.epochMilliseconds - start.epochMilliseconds).toBe(25 * 3_600_000);
	});
});
