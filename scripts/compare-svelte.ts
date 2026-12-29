/** Compare the two svelte-check backends on the same files without Vite Task's result cache. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function check(rust: boolean, tsconfig: string) {
	const start = performance.now();
	const result = spawnSync(
		"svelte-check",
		[
			"--tsconfig",
			tsconfig,
			"--output",
			"machine-verbose",
			...(rust ? ["--tsgo-experimental-api"] : []),
		],
		{ encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
	);
	if (result.error) throw result.error;
	const elapsed = ((performance.now() - start) / 1000).toFixed(2);
	const lines = result.stdout
		.trim()
		.split("\n")
		.map((line) => line.replace(/^\d+ /, ""));
	const summary = lines.at(-1)?.match(/^COMPLETED \d+ FILES (\d+) ERRORS (\d+) WARNINGS /);
	assert(summary, result.stderr + result.stdout);
	const [, errors, warnings] = summary;
	assert.equal(result.status, Number(errors) > 0 ? 1 : 0);
	// The API reports a different number of files. Compare every diagnostic, including
	// duplicates, severity, code, message and original source range, independent of order.
	const diagnostics = lines.filter((line) => line.startsWith("{")).sort();
	assert.equal(diagnostics.length, Number(errors) + Number(warnings));
	console.log(
		`${rust ? "tsrs" : "TypeScript"}  ${elapsed}s  ${errors} errors  ${warnings} warnings`,
	);
	return diagnostics;
}

function compare(tsconfig: string) {
	const reference = check(false, tsconfig);
	const candidate = check(true, tsconfig);
	assert.deepEqual(candidate, reference);
	return reference.map((line) => JSON.parse(line).code);
}

// A clean project alone cannot expose a checker that stops at the first syntax error.
const dir = mkdtempSync(".svelte-kit/check-diagnostics-");
try {
	writeFileSync(
		join(dir, "tsconfig.json"),
		JSON.stringify({ extends: "../../tsconfig.json", include: ["*.ts", "*.svelte"] }),
	);
	writeFileSync(join(dir, "syntax.ts"), "export const missing = ;");
	writeFileSync(join(dir, "type.ts"), 'export const count: number = "wrong";');
	writeFileSync(
		join(dir, "Probe.svelte"),
		'<script lang="ts">const word = "abc";</script><p>{word.missing}</p>',
	);
	const codes = compare(join(dir, "tsconfig.json"));
	for (const code of [1109, 2322, 2339]) assert(codes.includes(code), `Missing TS${code}`);
} finally {
	rmSync(dir, { recursive: true, force: true });
}

compare("tsconfig.json");
console.log("All diagnostics match.");
