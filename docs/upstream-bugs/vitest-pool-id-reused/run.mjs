// Two groups of test files; each file of the second claims a folder named after its
// VITEST_POOL_ID. Run it in an empty folder with `vitest` installed: it writes the files there.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

for (const folder of ["first", "second", "in-use"]) {
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder);
}
writeFileSync(
	"vitest.config.mjs",
	`export default { test: { projects: [
	{ test: { name: "first", include: ["first/*.test.mjs"], maxWorkers: 4 } },
	{ test: { name: "second", include: ["second/*.test.mjs"], maxWorkers: 3, sequence: { groupOrder: 1 } } },
] } };
`,
);
for (let i = 1; i <= 4; i++) {
	writeFileSync(
		`first/${i}.test.mjs`,
		`import { test } from "vitest";
// The file on id 1 is the group's last to end.
test("ends", () => new Promise((resolve) => setTimeout(resolve, process.env.VITEST_POOL_ID === "1" ? 500 : 0)));
`,
	);
}
for (let i = 1; i <= 9; i++) {
	writeFileSync(
		`second/${i}.test.mjs`,
		`import { mkdirSync, rmdirSync } from "node:fs";
import { test } from "vitest";
test("has its VITEST_POOL_ID to itself", async () => {
	const folder = "in-use/" + process.env.VITEST_POOL_ID;
	mkdirSync(folder); // EEXIST: another file that runs now has the same id
	await new Promise((resolve) => setTimeout(resolve, 300));
	rmdirSync(folder);
});
`,
	);
}
spawnSync("npx", ["vitest", "run", ...process.argv.slice(2)], { stdio: "inherit" });
