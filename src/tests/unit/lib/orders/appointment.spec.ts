import { describe, expect, test } from "vite-plus/test";

import { dayOfJob, daysOf, jobSpan, workerSpan } from "#lib/orders/index.ts";
import { at, day } from "#unit/temporal-support.ts";

describe("the days of a job", () => {
	const start = at("2026-10-05 08:00");
	const job = jobSpan(start, at("2026-10-07 17:00"));

	test("run from its start to its end; without an end it takes one", () => {
		expect(daysOf(job).map(String)).toEqual(["2026-10-05", "2026-10-06", "2026-10-07"]);
		expect(daysOf(jobSpan(start)).map(String)).toEqual(["2026-10-05"]);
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
