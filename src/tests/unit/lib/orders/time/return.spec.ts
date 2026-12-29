import { expect, test } from "vite-plus/test";

import { suggestReturn, type TravelDay } from "#lib/orders/time/return.ts";

const single: TravelDay = {
	day: Temporal.PlainDate.from("2026-12-24"),
	onlyVisit: true,
	nextCustomer: null,
	previousVisit: false,
};
const atlas = { ...single, onlyVisit: false, nextCustomer: "Bosch" };
const bosch = { ...single, onlyVisit: false, previousVisit: true };
const off = { on: false, copy: false };
const copy = { on: true, copy: true };
const estimate = { minutes: 15, distance: 9 };
const estimated = { on: true, copy: false, ...estimate };

test.each([
	["unscheduled call", { usualRoundTrip: true }, off],
	["one appointment, unknown destination", { travelDay: single }, off],
	["usual round trip", { travelDay: single, usualRoundTrip: true }, copy],
	["another customer next", { travelDay: atlas, usualRoundTrip: true }, off],
	["last visit of a chain", { travelDay: bosch, usualRoundTrip: true }, off],
	[
		"previous visit despite one remaining appointment",
		{ travelDay: { ...single, previousVisit: true }, usualRoundTrip: true },
		off,
	],
	["midday depot visit before Bosch", { travelDay: atlas, route: "same" }, copy],
	["reverse route available", { route: "same", estimate }, estimated],
	["another visit before returning to base", { travelDay: atlas, route: "base", estimate }, off],
	[
		"unnamed next visit",
		{ travelDay: { ...atlas, nextCustomer: null }, usualRoundTrip: true },
		off,
	],
	["Bosch to base", { travelDay: bosch, route: "base", estimate }, estimated],
	[
		"base via an unmeasured route",
		{ route: "base", usualRoundTrip: true, travelDay: single },
		{ on: true, copy: false },
	],
	["second work interval", { laterEntry: true, route: "same" }, off],
] as const)("%s", (_, input, expected) => {
	expect(suggestReturn(input)).toEqual(expected);
});

test.each([
	{ on: false, copy: false, minutes: 0, distance: 0 },
	{ on: true, copy: true, minutes: null, distance: 0 },
	{ on: true, copy: false, minutes: 15, distance: 9 },
])("saved or edited figures survive replanning: %o", (decision) => {
	expect(suggestReturn({ decision, laterEntry: true, route: "same", travelDay: atlas })).toEqual(
		decision,
	);
});
