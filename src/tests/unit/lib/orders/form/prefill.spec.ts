import { expect, test } from "vite-plus/test";

import { orderPrefill } from "#lib/orders/form/prefill.ts";

const options = {
	customers: [
		{ id: 1, code: "CUS-1" },
		{ id: 2, code: "CUS-2" },
	],
	equipments: [{ id: 7, customerId: 2, serialNumber: "SN 7", site: { id: 20 } }],
};
const from = (search: string) => orderPrefill(new URLSearchParams(search), options);

test("a customer fills in themselves, a unit its customer and site too", () => {
	expect(from("customer=CUS-1")).toEqual({ customerId: "1", siteId: "", unitIds: [] });
	expect(from("unit=SN%207")).toEqual({ customerId: "2", siteId: "20", unitIds: [7] });
	expect(from("customer=CUS-1&unit=SN%207")?.customerId).toBe("2");
});

test("an unknown or absent record fills in nothing", () => {
	expect(from("")).toBeUndefined();
	expect(from("customer=CUS-9")).toBeUndefined();
	expect(from("unit=SN%209")).toBeUndefined();
});
