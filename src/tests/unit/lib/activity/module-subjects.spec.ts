/**
 * The log says what changed about a module's records as it does for the core's: a subject type names
 * its fields (or leaves `fields` out when its actions say everything), and a field that refers to a
 * record names a type that has one.
 */
import { expect, test } from "vite-plus/test";

import {
	coreReferenceTypes,
	describeChanges,
	everyLoggedType,
	type SubjectType,
	subjectTypes,
} from "#lib/activity/index.ts";
import { modules } from "#lib/modules/manifests.ts";

const types = Object.entries<SubjectType>(subjectTypes(modules.map((module) => module.id)));

test("no subject type has empty fields", () => {
	const empty = types.filter(([, { fields }]) => fields && !Object.keys(fields).length);
	expect(empty.map(([type]) => type)).toEqual([]);
});

test("a field refers to a core record or to another logged type", () => {
	const known = new Set<string>([...coreReferenceTypes, ...everyLoggedType()]);
	const unknown = types.flatMap(([type, { fields = {} }]) =>
		Object.entries(fields).flatMap(([field, { ref }]) =>
			ref && !known.has(ref) ? [`${type}.${field}: ${ref}`] : [],
		),
	);
	expect(unknown).toEqual([]);
});

test("a quotation's new price shows, also after a long description", () => {
	const line = {
		kind: "labour",
		description: "Replace the motor and its brackets. ".repeat(4),
		materialId: null,
		quantity: 2,
		unitPrice: 5000,
		vat: 21,
		optional: false,
	};
	const same = { ...line, description: "Call-out" };
	const [change] = describeChanges(
		{
			lines: [
				[same, line],
				[same, { ...line, unitPrice: 6000 }],
			],
		},
		subjectTypes(["quotations"]).quotation,
	);
	expect(change.summary).toMatch(/^added Replace the motor.*60\.00.*; removed Replace.*50\.00/);
	expect(change.summary).not.toContain("Call-out");
});
