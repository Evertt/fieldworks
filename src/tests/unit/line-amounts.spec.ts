/**
 * One way to calculate what a line comes to: `lineAmount()` (`#lib/amounts.ts`), and in SQL
 * `lineAmountSql()` (`#lib/server/amounts.ts`). A quantity times a price of its own (materials,
 * purchases, hours at a rate) rounds half cents its own way, so it's refused.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../../..");

const quantity = "(?:quantity|hours|used)";
const price = "(?:price|cost|rate)";
/** Between the two: `line.quantity * line.unitPrice`, `${a.quantity} * (${b.unitPrice}`. */
const times = String.raw`[)}\s]*\*[\s($\{]*[\w.]*`;

/** A quantity multiplied by a price, in either order, in TypeScript or in SQL. */
const byHand = new RegExp(`${quantity}${times}${price}\\b|${price}${times}${quantity}\\b`, "gi");

/** The lines of `source` that multiply a quantity by a price. */
const handMade = (source: string) =>
	[...source.matchAll(byHand)].map(({ index }) => source.slice(0, index).split("\n").length);

const files = globSync(["src/**/*.{svelte,ts}", "scripts/**/*.ts"], { cwd: root }).filter(
	(path) =>
		!["src/lib/amounts.ts", "src/lib/server/amounts.ts"].includes(path) &&
		!path.startsWith("src/tests/") &&
		!path.includes("/tests/") &&
		!path.endsWith(".spec.ts"),
);

test("a line's amount is lineAmount() or lineAmountSql()", () => {
	const found = files.flatMap((path) =>
		handMade(readFileSync(join(root, path), "utf8")).map((line) => `${path}:${line}`),
	);
	expect(found, "use lineAmount(), or lineAmountSql() in a query").toEqual([]);
});

test.each([
	"Math.round(quantity * unitPrice)",
	"line.quantity * line.unitPrice",
	"Math.round(line.quantity * 100) / 100 + unitCost * line.quantity",
	"round(${orderLine.quantity} * ${orderLine.unitPrice})",
	"hours * (hourlyRate ?? STANDARD)",
	"o.laborHours * rate",
	"l.quantity * l.unit_price",
])("finds %s", (source) => expect(handMade(source)).toEqual([1]));

test.each(["(units * price) / 60", "lineAmount(quantity, unitPrice)", "quantity * 100"])(
	"leaves %s",
	(source) => expect(handMade(source)).toEqual([]),
);
