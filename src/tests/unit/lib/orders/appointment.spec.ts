import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";

import { overwriteGetTimeZone, runtimeTimeZone } from "#lib/dates.ts";
import {
	crewOn,
	dayOfJob,
	daysOf,
	jobSpan,
	lastDayFrom,
	movedWindow,
	workerSpan,
	worksOn,
} from "#lib/orders/index.ts";
import { checkWindow } from "#lib/orders/server/creation.ts";
import { at, day } from "#unit/temporal-support.ts";

describe("the days of a job", () => {
	const start = at("2026-10-05 08:00");
	const job = jobSpan(start, at("2026-10-07 17:00"));
	const october = { from: day("2026-10-01"), until: day("2026-10-31") };

	test("run from its start to its end; without an end it takes one", () => {
		expect(daysOf(job, october).map(String)).toEqual(["2026-10-05", "2026-10-06", "2026-10-07"]);
		expect(daysOf(jobSpan(start), october).map(String)).toEqual(["2026-10-05"]);
		expect(jobSpan(start, at("2026-10-06 00:00")).until).toEqual(day("2026-10-05"));
	});

	test("someone's own are counted from its first, and stay within a job that became shorter", () => {
		expect(workerSpan(job)).toEqual(job);
		const own = { fromDay: 1, untilDay: 2 };
		expect(workerSpan(job, own)).toEqual({ from: day("2026-10-06"), until: day("2026-10-07") });
		const short = jobSpan(start);
		expect(workerSpan(short, own)).toEqual(short);
	});

	test("are numbered, where there are several", () => {
		const long = { scheduledFor: start, scheduledUntil: at("2026-10-07 17:00") };
		expect(dayOfJob(long, day("2026-10-06"))).toBe("day 2 of 3");
		expect(dayOfJob(long, day("2026-10-08"))).toBe("");
		expect(dayOfJob({ scheduledFor: start }, day("2026-10-05"))).toBe("");
	});
});

test("only the days asked for are listed, however long the job", () => {
	const endless = jobSpan(at("2026-10-05 08:00"), at("9999-10-05 17:00"));
	const week = { from: day("2026-10-12"), until: day("2026-10-18") };
	expect(daysOf(endless, week)).toHaveLength(7);
	expect(daysOf(jobSpan(at("2026-10-05 08:00")), week)).toEqual([]);
});

test("a job takes at most a year: more is a mistyped one", () => {
	const start = at("2026-10-05 08:00");
	expect(() => checkWindow(start, at("2027-10-05 17:00"))).not.toThrow();
	expect(() => checkWindow(start, at("9999-10-07 17:00"), "until")).toThrow();
});

test("who's there on a day is its crew without those who have other days", () => {
	const job = { scheduledFor: at("2026-10-05 08:00"), scheduledUntil: at("2026-10-07 17:00") };
	const crew = [
		{ id: 1, days: null },
		{ id: 2, days: { fromDay: 1, untilDay: 2 } },
	];
	const ids = (on: string) => crewOn(job, crew, day(on)).map((one) => one.id);
	expect([ids("2026-10-05"), ids("2026-10-06"), ids("2026-10-08")]).toEqual([[1], [1, 2], []]);
	expect(crewOn({ scheduledFor: null }, crew, day("2026-10-05"))).toEqual([]);
});

describe("moving a job", () => {
	beforeEach(() => overwriteGetTimeZone(() => "Europe/Amsterdam"));
	afterEach(() => overwriteGetTimeZone(() => runtimeTimeZone));
	const instant = (local: string) =>
		Temporal.PlainDateTime.from(local).toZonedDateTime("Europe/Amsterdam").toInstant();
	const job = (from: string, until: string | null) => ({
		scheduledFor: instant(from),
		scheduledUntil: until ? instant(until) : null,
	});

	test("of several days keeps how many and the time it ends, also across a clock change", () => {
		// The clocks go back on 25 October 2026.
		const long = job("2026-10-20T08:00", "2026-10-22T17:00");
		expect(movedWindow(long, instant("2026-10-24T08:00"))).toEqual(
			job("2026-10-24T08:00", "2026-10-26T17:00"),
		);
		const midnight = job("2026-10-20T08:00", "2026-10-22T00:00");
		expect(movedWindow(midnight, instant("2026-10-24T08:00"))).toEqual(
			job("2026-10-24T08:00", "2026-10-26T00:00"),
		);
	});

	test("within a day keeps how long it takes", () => {
		expect(
			movedWindow(job("2026-10-20T08:00", "2026-10-20T10:30"), instant("2026-10-26T13:00")),
		).toEqual(job("2026-10-26T13:00", "2026-10-26T15:30"));
		expect(movedWindow(job("2026-10-20T08:00", null), instant("2026-10-26T13:00"))).toEqual(
			job("2026-10-26T13:00", null),
		);
	});

	test("to another last day makes it longer, shorter, or one of a day", () => {
		const long = job("2026-10-20T08:00", "2026-10-22T15:00");
		const start = long.scheduledFor;
		const until = (last: string | null) => movedWindow(long, start, last ? day(last) : null);
		expect(until("2026-10-23")).toEqual(job("2026-10-20T08:00", "2026-10-23T15:00"));
		expect(until(null)).toEqual(job("2026-10-20T08:00", null));
		expect(movedWindow(job("2026-10-20T08:00", null), start, day("2026-10-21"))).toEqual(
			job("2026-10-20T08:00", "2026-10-21T17:00"),
		);
	});

	test("moves the last day a form shows along", () => {
		const long = job("2026-10-20T08:00", "2026-10-22T15:00");
		expect(lastDayFrom(long, day("2026-11-02"))).toBe("2026-11-04");
		expect(lastDayFrom(job("2026-10-20T08:00", null), day("2026-11-02"))).toBe("");
	});
});

test("someone works on a job every day, or on the days of it that are theirs", () => {
	const job = { scheduledFor: at("2026-10-05 08:00"), scheduledUntil: at("2026-10-09 17:00") };
	const own = { fromDay: 1, untilDay: 2 };
	expect(worksOn(job, own, day("2026-10-05"))).toBe(false);
	expect(worksOn(job, own, day("2026-10-06"))).toBe(true);
	expect(worksOn(job, own, day("2026-10-08"))).toBe(false);
	// Without days of their own, also while it runs over or has no date.
	expect(worksOn(job, undefined, day("2026-10-12"))).toBe(true);
	expect(worksOn({ scheduledFor: null }, null, day("2026-10-05"))).toBe(true);
	expect(worksOn({ scheduledFor: null }, own, day("2026-10-06"))).toBe(false);
});
