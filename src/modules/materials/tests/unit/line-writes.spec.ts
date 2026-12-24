/**
 * One way to change an order's material lines: `changeLines()` (`server/lines.ts`), which reads the
 * lines it had, checks and prices the new ones, moves their stock and logs them. So nothing else
 * writes `order_line` or its places, but the seed.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../../../../..");

const writes =
	/\.(?:insert|update|delete)\((?:orderLine|lineLocation)\)|\binsert(?:Rows|Batches)\((?:\s*tx,)?\s*(?:orderLine|lineLocation)\b/g;

const files = globSync("src/**/*.{svelte,ts}", { cwd: root }).filter(
	(path) =>
		path !== "src/modules/materials/server/lines.ts" &&
		!path.includes("/tests/") &&
		!path.includes("seed"),
);

const found = (source: string) => source.match(writes) ?? [];

test("an order's lines are written by changeLines() only", () => {
	const offenders = files.filter(
		(path) => found(readFileSync(join(root, path), "utf8")).length > 0,
	);
	expect(
		offenders,
		"use changeLines() (materials' server/lines.ts, or api/lines.server.ts)",
	).toEqual([]);
});

test("finds the writes there are", () => {
	const service = readFileSync(join(root, "src/modules/materials/server/lines.ts"), "utf8");
	expect(found(service)).toHaveLength(4);
});
