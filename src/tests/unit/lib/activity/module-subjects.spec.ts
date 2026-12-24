/**
 * The log says what changed about a module's records as it does for the core's: a subject type names
 * its fields (or leaves `fields` out when its actions say everything), and a field that refers to a
 * record names a type that has one.
 */
import { expect, test } from "vite-plus/test";

import {
	coreReferenceTypes,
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
