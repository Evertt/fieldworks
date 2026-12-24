/** The data model's diagram: every table is in it and explained, and what it draws holds together. */
import { expect, test } from "vite-plus/test";

import { moduleIds } from "#lib/modules/ids.ts";
import {
	core,
	drawingOf,
	findTable,
	partOf,
	partOfModule,
	parts,
	tables,
} from "#wiki/widgets/data-model/data-model.ts";
import { tableNotes } from "#wiki/widgets/data-model/table-notes.ts";

const names = Object.keys(tables).toSorted();

test("every table is in exactly one part, and no part has a table that's gone", () => {
	expect(parts.flatMap((part) => part.tables).toSorted()).toEqual(names);
	expect(core.tables.filter((name) => !(name in tables))).toEqual([]);
});

test("every table has a line that says what it holds", () => {
	expect(Object.keys(tableNotes).toSorted()).toEqual(names);
});

test("every module's tables are in a part", () => {
	expect(moduleIds.filter((id) => !partOfModule(id))).toEqual([]);
});

test("a reference leaves the organization out", () => {
	expect(tables.order_site).toEqual({
		columns: ["order_id", "customer_id", "site_id"],
		primaryKey: ["order_id"],
		references: [
			{ to: "order", columns: ["order_id"] },
			{ to: "order", columns: ["customer_id", "order_id"] },
			{ to: "customer_site", columns: ["customer_id", "site_id"] },
		],
	});
});

test.each([core, ...parts].map((part) => [part.id, part] as const))(
	"the drawing of %s has its tables apart, and a line for each reference",
	(_, part) => {
		const { boxes, lines, width, height } = drawingOf(part);
		expect(boxes.filter((box) => !box.outside).map((box) => box.name)).toEqual([...part.tables]);
		for (const box of boxes) {
			expect(box.x + box.width).toBeLessThanOrEqual(width);
			expect(box.y + box.height).toBeLessThanOrEqual(height);
			const over = boxes.filter(
				(other) =>
					other !== box &&
					other.x < box.x + box.width &&
					box.x < other.x + other.width &&
					other.y < box.y + box.height &&
					box.y < other.y + other.height,
			);
			expect(over.map((other) => `${box.name} on ${other.name}`)).toEqual([]);
		}
		if (part === core) return;
		const drawn = new Set(lines.map((line) => `${line.from} ${line.to}`));
		const missing = part.tables.flatMap((name) =>
			tables[name].references
				.filter(({ to }) => to !== name && !drawn.has(`${name} ${to}`))
				.map(({ to }) => `${name} ${to}`),
		);
		expect(missing).toEqual([]);
	},
);

test("a table is found by its name, or a piece of it", () => {
	expect(findTable("Order site")).toBe("order_site");
	expect(findTable("signoff")).toBe("order_signoff");
	expect(findTable("order")).toBe("order");
	expect(findTable("nothing like it")).toBeUndefined();
	expect(partOf("order_site")?.id).toBe("orders");
});
