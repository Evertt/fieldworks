import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../..");
const source = (file: string) => readFileSync(join(root, file), "utf8");

test("only enqueue writes runs and only claimRun prepares mail or claims a queued run", () => {
	const engine = source("server/engine.ts");
	const outside = engine.replace(/(?:async )?function (?:enqueue|claimRun)\([\s\S]*?^\}/gm, "");
	expect(outside).not.toMatch(/\.insert\(automationRun\)|\bmailsFor\(|automations_interrupted\(/);
	for (const file of globSync("server/*.ts", { cwd: root })) {
		if (file !== "server/engine.ts")
			expect(source(file), file).not.toMatch(/\.(insert|update)\(automationRun\)/);
	}
});

test("use the decoded rule in the runner, list and dialog", () => {
	for (const file of [
		"server/engine.ts",
		"settings/when.ts",
		"settings/automation-dialog.svelte",
	]) {
		expect(source(file), file).not.toMatch(
			/\b(?:rule|row|automation)\??\.(?:body|subject|toCustomer|toEngineers|toReporter|address|dateField|days)\b/,
		);
	}
});
