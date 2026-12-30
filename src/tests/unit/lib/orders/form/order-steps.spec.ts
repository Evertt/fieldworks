import { expect, test } from "vite-plus/test";

import { orderFields } from "#lib/orders/form/order-schema.ts";
import {
	orderChanges,
	firstRefusedStep,
	missingAnswers,
	moveInTrail,
	orderSteps,
	reachableStep,
} from "#lib/orders/form/order-steps.ts";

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

test("what a step still needs is also what keeps the next one out of reach", () => {
	const nothing = { customer: false, hasSites: false, site: false, type: false, description: "" };
	const at = (answers: Partial<typeof nothing>) => {
		const missing = missingAnswers({ ...nothing, ...answers });
		const step = reachableStep(missing);
		return [step, missing[orderSteps[step - 1]]];
	};
	expect(at({})).toEqual([1, "customer"]);
	expect(at({ customer: true, hasSites: true })).toEqual([1, "site"]);
	// A customer without sites is the place itself.
	expect(at({ customer: true })).toEqual([2, "type"]);
	expect(at({ customer: true, hasSites: true, site: true })).toEqual([2, "type"]);
	// Later answers don't make up for an earlier one that's missing.
	expect(at({ customer: true, description: "Door sticks" })).toEqual([2, "type"]);
	expect(at({ customer: true, type: true, description: "  " })).toEqual([3, "work"]);
	expect(at({ customer: true, type: true, description: "Door sticks" })).toEqual([4, undefined]);
});

test("going on adds an entry, and going to a step that was shown goes back to it", () => {
	expect(moveInTrail([1], 2)).toEqual({ replace: false, trail: [1, 2] });
	expect(moveInTrail([1, 2, 3], 2)).toEqual({ back: 1 });
	expect(moveInTrail([1, 2, 3, 4], 1)).toEqual({ back: 3 });
	expect(moveInTrail([1], 4)).toEqual({ replace: false, trail: [1, 4] });
	// A skipped one takes the later one's place, so back still goes to an earlier step.
	expect(moveInTrail([1, 4], 3)).toEqual({ replace: true, trail: [1, 3] });
});

function input<T>(initial: T) {
	let value = initial;
	return {
		set(next: T) {
			value = next;
		},
		value: () => value,
	};
}
function order() {
	const fields = {
		customerId: input("1"),
		siteId: input("4"),
		equipmentIds: input(["7"]),
		contactName: input("Ada"),
		contactPhone: input("123"),
		contactEmail: input("office@example.org"),
		scheduledFor: input(""),
		scheduledUntil: input(""),
		scheduledTime: input(""),
		untilTime: input(""),
	};
	return { fields, ...orderChanges(() => fields) };
}

test("changing site clears the units and contact, changing customer also clears the site", () => {
	const { fields, chooseSite, chooseCustomer } = order();
	chooseSite("5");
	expect(fields.siteId.value()).toBe("5");
	expect(fields.customerId.value()).toBe("1");
	expect(fields.equipmentIds.value()).toEqual([]);
	expect([
		fields.contactName.value(),
		fields.contactPhone.value(),
		fields.contactEmail.value(),
	]).toEqual(["", "", ""]);
	fields.equipmentIds.set(["8"]);
	chooseCustomer("2");
	expect(fields.customerId.value()).toBe("2");
	expect(fields.siteId.value()).toBe("");
	expect(fields.equipmentIds.value()).toEqual([]);
});

test("a new plan defaults its times, keeps edits and drops an end before its start", () => {
	const { fields, planOn, lastOn } = order();
	planOn("2033-06-07");
	expect(fields.scheduledTime.value()).toBe("08:00");
	lastOn("2033-06-07");
	expect(fields.untilTime.value()).toBe("");
	lastOn("2033-06-08");
	expect(fields.untilTime.value()).toBe("17:00");
	fields.scheduledTime.set("09:30");
	fields.untilTime.set("16:00");
	planOn("2033-06-09");
	expect(fields.scheduledUntil.value()).toBe("");
	lastOn("2033-06-10");
	expect(fields.scheduledTime.value()).toBe("09:30");
	expect(fields.untilTime.value()).toBe("16:00");
	planOn("");
	expect([
		fields.scheduledTime.value(),
		fields.scheduledUntil.value(),
		fields.untilTime.value(),
	]).toEqual(["", "", ""]);
});
