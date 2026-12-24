/** Disposable, offline import proof. No supplied database or credentials are accepted. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import type { migrateFolder } from "./import.ts";
import { hash } from "./plan.ts";
import { sample } from "./sample.ts";

process.umask(0o077);
const root = mkdtempSync(resolve(".my24-proof-"));
const database = join(root, "target.db");
const folder = join(root, "sample");
console.log("Proof directory", root);
const env = {
	...process.env,
	DATABASE_URL: "file:" + database,
	PHOTOS_DIR: join(root, "photos"),
	ANTHROPIC_API_KEY: "",
};
function run(
	command: string,
	args: string[],
	output: "inherit" | "pipe" | number = "inherit",
	input?: string,
) {
	const result = spawnSync(command, args, {
		env,
		encoding: "utf8",
		stdio: [input ? "pipe" : "ignore", output, "inherit"],
		input,
	});
	if (result.error) throw result.error;
	if (result.status !== 0) throw Error(command + " " + args[0] + " failed");
	return result.stdout;
}
function migrate(name: string) {
	const report = join(root, name + ".json");
	const fd = openSync(report, "wx");
	console.log(name);
	try {
		run(
			process.execPath,
			[
				"scripts/my24/cli.ts",
				folder,
				"--organization",
				"sample",
				...(name === "rehearsal" ? ["--dry-run"] : []),
			],
			fd,
		);
	} finally {
		closeSync(fd);
	}
	const result = JSON.parse(readFileSync(report, "utf8")) as ReturnType<typeof migrateFolder>;
	assert.deepEqual(result.errors, []);
	for (const row of Object.values(result.tables)) {
		assert.equal(row.read, row.skipped + row.imported);
		assert.equal(row.failed, 0);
	}
	return result;
}
const counts = sample(folder);
console.log(
	Object.keys(counts).length,
	"tables,",
	Object.values(counts).reduce((a, b) => a + b, 0),
	"source rows",
);
run("pnpm", ["db:migrate"]);
const owner = run(
	process.execPath,
	[
		"src/lib/server/db/create-organization.ts",
		"--org",
		"Synthetic Works",
		"--slug",
		"sample",
		"--owner-email",
		"owner@example.invalid",
		"--owner-name",
		"Synthetic Owner",
		"--modules",
		"automations,workforce,quotations,purchasing,partners,trips,invoices,contracts,maintenance,schedule,materials",
	],
	"pipe",
);
const digest = () => hash(readFileSync(database));
const before = digest();
const rehearsal = migrate("rehearsal");
assert.equal(digest(), before);
assert.equal(existsSync(env.PHOTOS_DIR), false);
const applied = migrate("import");
assert.deepEqual(applied.source, counts);
assert.deepEqual(applied.target, rehearsal.target);
assert.deepEqual(applied.controls, rehearsal.controls);
// Independent expectations for the default seed guard against losing a whole projection
// even if the importer and its report agree with each other.
assert.partialDeepStrictEqual(applied.controls, {
	ordersByMappedStatus: {
		target: {
			completed: 19200,
			scheduled: 399,
			in_progress: 80,
			quote: 161,
			cancelled: 80,
			awaiting_acceptance: 80,
		},
	},
	time: {
		target: {
			visits: 19200,
			orderMinutes: 1163810,
			orderTravel: 480000,
			otherEntries: 10000,
			otherMinutes: 900000,
			otherTravel: 0,
		},
	},
	invoiceCents: { target: { count: 3827, gross: 37045360 } },
	quotationCents: { target: { count: 2496, gross: 30201600 } },
	stockHundredthsBySourceLocation: { target: { "1": 12310400, "26": 323900 } },
});
assert.equal(applied.target.equipment.insert, 6000);
assert.equal(applied.target.order_document.insert, 4192);
assert.equal(applied.target.trip.insert, 500);
assert.equal(applied.target.purchase_order.insert, 1000);
const after = digest();
assert.notEqual(after, before);
const replay = migrate("replay");
assert.equal(digest(), after);
assert.deepEqual(replay.controls, applied.controls);
assert.deepEqual(Object.keys(replay.target), Object.keys(applied.target));
let records = 0;
for (const [table, row] of Object.entries(replay.target)) {
	assert.equal(row.insert + row.update, 0);
	assert.equal(row.unchanged, applied.target[table].insert);
	records += row.unchanged;
}
for (const row of Object.values(replay.tables)) assert.equal(row.read, row.skipped);
console.log(records, "unchanged projections, identical database on replay");
const lock = "/tmp/fieldworks-tests.lock";
const pageCheck = [process.execPath, "scripts/my24/check-pages.ts", root];
if (process.platform === "darwin") run("lockf", ["-k", lock, ...pageCheck], "inherit", owner);
else run("flock", [lock, ...pageCheck], "inherit", owner);
