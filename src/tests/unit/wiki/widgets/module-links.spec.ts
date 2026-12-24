/** The modules' connections: every module has its place, and every place and hook of the core a name. */
import app from "virtual:wiki-app";
import { expect, test } from "vite-plus/test";

import { moduleIds } from "#lib/modules/ids.ts";
import {
	hookNames,
	linksDrawing,
	linksOf,
	placeNames,
	placeOf,
} from "#wiki/widgets/module-links/module-links.ts";

test("every module is drawn, inside the drawing and apart from the others", () => {
	const { width, height, nodeWidth, nodeHeight } = linksDrawing;
	const places = moduleIds.map((id) => ({ id, ...placeOf(id) }));
	for (const { id, x, y } of places) {
		expect(x + nodeWidth, id).toBeLessThanOrEqual(width);
		expect(y + nodeHeight, id).toBeLessThanOrEqual(height);
		const over = places.filter(
			(other) => other.id !== id && other.x === x && Math.abs(other.y - y) < nodeHeight,
		);
		expect(over, id).toEqual([]);
	}
});

test("what a module needs and uses comes from the manifests", () => {
	expect(linksOf("parts-shop")).toEqual({
		needs: expect.arrayContaining(["materials", "partner-programme"]),
		uses: expect.any(Array),
		usedBy: ["checklists"],
	});
});

test("every place a module adds to has a name", () => {
	const places = Object.values(app.modules).flatMap((module) => module.places);
	expect(places.filter((place) => !placeNames[place])).toEqual([]);
	expect(app.modules.materials.places).toContain("orders.form");
});

test("every named hook is one a module still uses", () => {
	const used = new Set(Object.values(app.modules).flatMap((module) => module.hooks));
	expect(Object.keys(hookNames).filter((hook) => !used.has(hook))).toEqual([]);
	expect(app.modules.materials.hooks).toContain("saving");
});
