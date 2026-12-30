import { readFileSync } from "node:fs";

import { expect, test } from "vite-plus/test";

const source = (file: string) => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
test("workforce reads use the admitted viewer and decoded absence dates", () => {
	const rows = source("server/sheet-rows.ts");
	for (const type of ["workforce_time", "workforce_absence"])
		expect(rows).toContain('visibleOrNone("' + type + '"');
	expect(source("workforce.remote.ts")).not.toMatch(/sheet\([^)]*,\s*(true|false)/);
	for (const file of [
		"absences.svelte",
		"absence-editor.svelte",
		"server/read.ts",
		"server/sheet.ts",
	]) {
		expect(source(file), file).not.toMatch(/row\??\.end\b|!row\.typeId/);
	}
});
test("the sheet and import reconciliation count the same daily credits", () => {
	for (const file of ["server/sheet.ts", "../../../scripts/my24/reconcile.ts"])
		expect(source(file), file).toContain("leaveDays(");
});
