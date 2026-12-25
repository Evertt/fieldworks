import { describe, expect, test } from "vite-plus/test";

import type { OrderStatus } from "#lib/models.ts";
import { progressSteps } from "#lib/orders/detail/progress.ts";

const states = (status: OrderStatus) => progressSteps(status, true).map((step) => step.state);

describe("an order's steps", () => {
	test("are done behind it, current where it is, and to come ahead of it", () => {
		expect(progressSteps("scheduled", true)).toEqual([
			{ key: "quote", status: "quote", state: "done" },
			{ key: "scheduled", status: "scheduled", state: "current" },
			{ key: "in_progress", status: "in_progress", state: "upcoming" },
			{ key: "completed", status: "completed", state: "upcoming" },
			{ key: "invoiced", status: "invoiced", state: "upcoming" },
		]);
	});

	test("name the step it's at by its own status", () => {
		expect(progressSteps("awaiting_acceptance", true)[0]).toMatchObject({
			status: "awaiting_acceptance",
			state: "current",
		});
		expect(progressSteps("on_the_way", true)[2]).toMatchObject({
			status: "on_the_way",
			state: "current",
		});
	});

	test("are all done once it's invoiced, and there are none for a cancelled one", () => {
		expect(new Set(states("invoiced"))).toEqual(new Set(["done"]));
		expect(states("cancelled")).toEqual([]);
	});

	test("end with the work where nothing invoices, unless it was invoiced", () => {
		const keys = (status: OrderStatus) => progressSteps(status, false).map((step) => step.key);
		expect(keys("scheduled").at(-1)).toBe("completed");
		expect(progressSteps("completed", false).at(-1)).toMatchObject({ state: "done" });
		expect(keys("invoiced").at(-1)).toBe("invoiced");
	});
});
