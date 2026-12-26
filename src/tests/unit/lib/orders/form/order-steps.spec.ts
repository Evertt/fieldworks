import { expect, test } from "vite-plus/test";

import { orderFields } from "#lib/orders/form/order-schema.ts";
import { firstRefusedStep, moveInTrail, reachableStep } from "#lib/orders/form/order-steps.ts";

test("a refusal leads to the first step with a refused field, a module's part to the last", () => {
	expect(firstRefusedStep([["modules", "materials", "lines", 0], ["description"]])).toBe(3);
	expect(firstRefusedStep([["untilTime"], ["contactEmail"]])).toBe(1);
	expect(firstRefusedStep([["modules", "materials"]])).toBe(4);
	// A problem of the form as a whole is shown on every step.
	expect(firstRefusedStep([[]])).toBeUndefined();
	expect(firstRefusedStep([])).toBeUndefined();
	for (const field of Object.keys(orderFields)) {
		expect(firstRefusedStep([[field]]), field).toBeGreaterThan(0);
	}
});

test("a step can be reached once those before it are complete", () => {
	const none = { contact: false, order: false, work: false, extra: true };
	expect(reachableStep(none)).toBe(1);
	expect(reachableStep({ ...none, contact: true })).toBe(2);
	// Later answers don't make up for an earlier one that's missing.
	expect(reachableStep({ ...none, contact: true, work: true })).toBe(2);
	expect(reachableStep({ contact: true, order: true, work: true, extra: true })).toBe(4);
});

test("going on adds an entry, and going to a step that was shown goes back to it", () => {
	expect(moveInTrail([1], 2)).toEqual({ replace: false, trail: [1, 2] });
	expect(moveInTrail([1, 2, 3], 2)).toEqual({ back: 1 });
	expect(moveInTrail([1, 2, 3, 4], 1)).toEqual({ back: 3 });
	expect(moveInTrail([1], 4)).toEqual({ replace: false, trail: [1, 4] });
	// A skipped one takes the later one's place, so back still goes to an earlier step.
	expect(moveInTrail([1, 4], 3)).toEqual({ replace: true, trail: [1, 3] });
});
