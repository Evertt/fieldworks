import { describe, expect, test } from "vite-plus/test";

import { exampleEmail, missingFields, readWithRules } from "#modules/transport/intake.ts";
import { departmentFigures } from "#modules/transport/model.ts";

const customers = ["Hendrix Foods", "Plus Retail", "Coolblue"];
const today = Temporal.PlainDate.from("2026-12-10");

describe("readWithRules", () => {
	test("reads the handbook's Hendrix Foods email, and leaves what it doesn't say missing", () => {
		const draft = readWithRules(exampleEmail, customers, today);
		expect(draft).toMatchObject({
			customer: "Hendrix Foods",
			reference: "PO-88412",
			pallets: 18,
			pickupName: "DC Veghel",
			pickupAddress: "Industrieweg 4, Veghel",
			pickupDate: "2026-12-11",
			pickupTime: "08:30",
			deliveryName: "Albert Heijn DC Zwolle",
			deliveryAddress: "Zwolle",
			deliveryDate: "2026-12-11",
			deliveryTime: null,
		});
		expect(missingFields(draft)).toEqual(["deliveryTime"]);
	});

	test("invents nothing for an email without an order", () => {
		const draft = readWithRules("Hallo, bel me even terug?", customers, today);
		expect(missingFields(draft)).toHaveLength(11);
		expect(draft.customer).toBeNull();
	});
});

test("departmentFigures adds revenue and margin per department, and storage per pallet day", () => {
	expect(
		departmentFigures(
			[
				{ execution: "own", revenueCents: 100_000, costCents: 60_000 },
				{ execution: "charter", revenueCents: 50_000, costCents: 41_000 },
			],
			10,
			2,
		),
	).toEqual({
		own: { revenueCents: 100_000, marginCents: 40_000 },
		charter: { revenueCents: 50_000, marginCents: 9_000 },
		warehouse: { revenueCents: 1_700, marginCents: 1_700 },
	});
});
