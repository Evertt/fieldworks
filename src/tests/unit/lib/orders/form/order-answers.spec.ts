import { expect, test } from "vite-plus/test";

import { orderAnswers } from "#lib/orders/form/order-answers.ts";

type Options = Parameters<typeof orderAnswers>[1];

// Only what the rules look at: customer 1 has one site, customer 2 has two.
const options = {
	customers: [{ id: 1 }, { id: 2 }],
	sites: [
		{ id: 10, customerId: 1 },
		{ id: 20, customerId: 2 },
		{ id: 21, customerId: 2 },
	],
	equipments: [
		{ id: 100, customerId: 1, site: { id: 10 }, specialty: null },
		{ id: 200, customerId: 2, site: { id: 20 }, specialty: null },
		{ id: 210, customerId: 2, site: { id: 21 }, specialty: "hvac" },
	],
	engineers: [
		{ id: 1, name: "Ada", specialty: "electrical", active: true },
		{ id: 2, name: "Ben", specialty: "hvac", active: true },
		{ id: 3, name: "Cas", specialty: "hvac", active: false },
	],
} as unknown as Options;

const untouched = { customerId: undefined, siteId: undefined, unitIds: undefined };
const ids = (units: readonly { id: number }[]) => units.map((unit) => unit.id);

test("a customer's only site is chosen for them, one of several isn't", () => {
	expect(orderAnswers({ ...untouched, customerId: "1" }, options).siteId).toBe("10");
	const several = orderAnswers({ ...untouched, customerId: "2", siteId: "" }, options);
	expect(several.site).toBeUndefined();
	expect(ids(several.units)).toEqual([200, 210]);
	const chosen = orderAnswers({ ...untouched, customerId: "2", siteId: "21" }, options);
	expect(ids(chosen.units)).toEqual([210]);
});

test("another customer's site doesn't count", () => {
	expect(orderAnswers({ ...untouched, customerId: "2", siteId: "10" }, options).site).toBe(
		undefined,
	);
});

test("starts from the record it was opened from, until something else is chosen", () => {
	const prefill = { customerId: "2", siteId: "21", unitIds: [210] };
	const started = orderAnswers(untouched, options, prefill);
	expect([started.customer?.id, started.site?.id, started.unitIds]).toEqual([2, 21, [210]]);
	const cleared = orderAnswers({ customerId: "", siteId: "", unitIds: [] }, options, prefill);
	expect([cleared.customer, cleared.site, cleared.unitIds]).toEqual([undefined, undefined, []]);
});

test("offers the active engineers, those who service the chosen units first", () => {
	const names = (unitIds: string[]) =>
		orderAnswers({ customerId: "2", siteId: "21", unitIds }, options).engineers.map(
			(engineer) => engineer.label,
		);
	expect(names(["210"])).toEqual(["Ben", "Ada"]);
	expect(names([]).sort()).toEqual(["Ada", "Ben"]);
});
