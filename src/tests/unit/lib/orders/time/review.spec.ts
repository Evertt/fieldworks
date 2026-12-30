import { expect, test } from "vite-plus/test";

import { reviewInterval } from "#lib/orders/time/review.ts";

const zone = "Europe/Amsterdam";
const instant = (s: string) => Temporal.Instant.from("2026-" + s);
const visit = {
	departedAt: instant("12-29T07:00Z"),
	startedAt: instant("12-29T07:20Z"),
	completedAt: null,
};

test("the proposal stops at the explicit review time, independently of when it is signed", () => {
	expect(reviewInterval(visit, instant("12-29T08:50Z"), zone)).toMatchObject({
		workStart: "08:20",
		workEnd: "09:50",
		duration: 90,
		travelToMinutes: 20,
	});
	const direct = { ...visit, departedAt: null, startedAt: instant("12-29T09:15Z") };
	expect(reviewInterval(direct, instant("12-29T13:15Z"), zone)).toMatchObject({
		duration: 240,
		travelToMinutes: 0,
	});
	expect(
		reviewInterval({ ...visit, startedAt: null }, instant("12-29T13:15Z"), zone),
	).toBeUndefined();
});

test.each([
	["12-29T07:20Z", "12-29T07:21Z"],
	["12-29T07:20Z", "12-29T07:17Z"],
	["12-29T22:30Z", "12-29T22:59Z"],
	["12-29T22:30Z", "12-29T23:15Z"],
	["03-29T00:50Z", "03-29T01:10Z"],
	["10-25T00:10Z", "10-25T01:50Z"],
	["12-29T00:00Z", "12-29T17:10Z"],
])("asks for editing if the clocks cannot safely represent %s to %s", (start, end) => {
	expect(
		reviewInterval({ ...visit, startedAt: instant(start) }, instant(end), zone),
	).toBeUndefined();
});
