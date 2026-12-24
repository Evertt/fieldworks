/** The texts of an automation's mail (`template.ts`). */
import { expect, test } from "vite-plus/test";

import { fillIn, unknownVariables } from "#modules/automations/template.ts";

test("fills in what a text names, and leaves out what isn't known", () => {
	expect(
		fillIn("{{order}} voor {{ customer }}{{note}}", { order: "O-1", customer: "Riedel" }),
	).toBe("O-1 voor Riedel");
});

test("finds the names that are no variable", () => {
	expect(unknownVariables("{{order}} {{ klant }} {{constructor}} {{}}")).toEqual([
		"klant",
		"constructor",
		"",
	]);
});
