/**
 * What an activity action means to those who follow its record is declared once
 * (`#lib/activity/policy.ts`). The versions, the feeds and the tab ask it, so none of them names an
 * action that isn't an ordinary change.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vite-plus/test";

import { actionPolicy, actionsWithoutEdit, hearsStream } from "#lib/activity/policy.ts";

const root = join(import.meta.dirname, "../../../../..");

describe("actionPolicy", () => {
	test("an action without an entry, and a change of a type only, is an ordinary change", () => {
		for (const action of ["updated", "issued", "toString", undefined]) {
			expect(actionPolicy(action)).toEqual({ stream: "record", edits: true });
		}
	});

	test("a message is private to the office and the engineer, and edits nothing", () => {
		for (const action of ["field_message", "office_message"]) {
			const { stream, edits } = actionPolicy(action);
			expect(edits).toBe(false);
			expect(hearsStream("customer", stream)).toBe(false);
			for (const audience of ["office", "engineer", "system"] as const) {
				expect(hearsStream(audience, stream)).toBe(true);
			}
		}
		expect(actionsWithoutEdit.toSorted()).toEqual([
			"field_message",
			"note_added",
			"office_message",
		]);
	});
});

test("only who logs these actions, words them or rings a bell for them names them", () => {
	const names = new RegExp(`"(?:${actionsWithoutEdit.join("|")})"`);
	const found = globSync(["src/**/*.{ts,svelte}"], {
		cwd: root,
		exclude: ["src/tests/**", "src/modules/*/tests/**", "src/lib/paraglide/**", "**/*.gen.ts"],
	}).filter((file) => names.test(readFileSync(join(root, file), "utf8")));
	expect(found.toSorted()).toEqual([
		"src/lib/models.ts",
		"src/lib/orders/server/messages.ts",
		"src/lib/orders/server/notes.ts",
		"src/lib/server/notifications/rules.ts",
	]);
});
