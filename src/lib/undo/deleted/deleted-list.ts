import { type coreSubjectTypes, subjectTypes } from "#lib/activity/index.ts";
import { defineList, oneOf } from "#lib/components/data-table/list-definition.ts";
import { moduleIds } from "#lib/modules/ids.ts";
import type { modules } from "#lib/modules/manifests.ts";

type ModuleSubjects = Extract<(typeof modules)[number], { subjects: unknown }>["subjects"];
type Restorable<T> = T extends unknown
	? {
			[K in keyof T]: T[K] extends { restorable: true } ? K : never;
		}[keyof T]
	: never;
type Kind = Restorable<typeof coreSubjectTypes | ModuleSubjects>;

export const subjects = subjectTypes(moduleIds);
export const kinds = Object.keys(subjects).filter((kind) => subjects[kind].restorable) as [
	Kind,
	...Kind[],
];

/** The longest reason customer service may give, in characters. */
export const REASON_MAX = 500;

export const deletedList = defineList({
	columns: {
		kind: { filter: oneOf(kinds) },
		name: { sort: true },
		by: {},
		deletedOn: { sort: true },
		keptUntil: { sort: true },
	},
	defaults: { sort: [{ id: "deletedOn", desc: true }] },
});
