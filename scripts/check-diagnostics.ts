/** A syntax error must not suppress type or template errors in other files. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = mkdtempSync(".svelte-kit/check-diagnostics-");
try {
	const tsconfig = join(dir, "tsconfig.json");
	writeFileSync(
		tsconfig,
		JSON.stringify({ extends: "../../tsconfig.json", include: ["*.ts", "*.svelte"] }),
	);
	writeFileSync(join(dir, "syntax.ts"), "export const missing = ;");
	writeFileSync(join(dir, "type.ts"), 'export const count: number = "wrong";');
	writeFileSync(
		join(dir, "Probe.svelte"),
		'<script lang="ts">const word = "abc";</script><p>{word.missing}</p>',
	);

	const result = spawnSync(
		"svelte-check",
		["--tsgo-experimental-api", "--tsconfig", tsconfig, "--output", "machine-verbose"],
		{ encoding: "utf8" },
	);
	if (result.error) throw result.error;
	const output = result.stderr + result.stdout;
	assert.equal(result.status, 1, output);
	const codes = result.stdout
		.split("\n")
		.map((line) => line.replace(/^\d+ /, ""))
		.filter((line) => line.startsWith("{"))
		.map((line) => JSON.parse(line).code);
	for (const code of [1109, 2322, 2339])
		assert(codes.includes(code), `Missing TS${code}\n${output}`);
	console.log("Syntax, type and Svelte template errors were all reported.");
} finally {
	rmSync(dir, { recursive: true, force: true });
}
