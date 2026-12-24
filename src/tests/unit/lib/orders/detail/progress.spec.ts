import { describe, expect, test } from "vite-plus/test";

import type { OrderStatus } from "#lib/models.ts";
import { progressSteps } from "#lib/orders/detail/progress.ts";

const states = (status: OrderStatus) => progressSteps(status).map((step) => step.state);

describe("an order's steps", () => {
	test("are done behind it, current where it is, and to come ahead of it", () => {
		expect(progressSteps("scheduled")).toEqual([
			{ key: "quote", status: "quote", state: "done" },
			{ key: "scheduled", status: "scheduled", state: "current" },
			{ key: "in_progress", status: "in_progress", state: "upcoming" },
			{ key: "completed", status: "completed", state: "upcoming" },
			{ key: "invoiced", status: "invoiced", state: "upcoming" },
		]);
	});

	test("name the step it's at by its own status", () => {
		expect(progressSteps("awaiting_acceptance")[0]).toMatchObject({
			status: "awaiting_acceptance",
			state: "current",
		});
		expect(progressSteps("on_the_way")[2]).toMatchObject({
			status: "on_the_way",
			state: "current",
		});
	});

	test("are all done once it's invoiced, and there are none for a cancelled one", () => {
		expect(new Set(states("invoiced"))).toEqual(new Set(["done"]));
		expect(states("cancelled")).toEqual([]);
	});
});
