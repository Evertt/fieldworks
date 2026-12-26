import { expect, test } from "vite-plus/test";

import { boundsOf, initials, isPlaced, pinsOf } from "#modules/map/place.ts";

const ede = { latitude: 52.045, longitude: 5.665 };
const zwolle = { latitude: 52.517, longitude: 6.083 };

test("jobs at one place share a pin, and those without a place have none", () => {
	const jobs = [
		{ id: 1, site: ede },
		{ id: 2, site: zwolle },
		{ id: 3, site: { ...ede } },
		{ id: 4, site: { latitude: null, longitude: null } },
		{ id: 5, site: null },
	];
	expect(pinsOf(jobs).map((pin) => [pin.place, pin.jobs.map((job) => job.id)])).toEqual([
		[ede, [1, 3]],
		[zwolle, [2]],
	]);
});

test("the equator and Greenwich are places", () => {
	expect(isPlaced({ latitude: 0, longitude: 0 })).toBe(true);
	expect(isPlaced({ latitude: 52, longitude: null })).toBe(false);
	expect(isPlaced(undefined)).toBe(false);
});

test("the box around places", () => {
	expect(boundsOf([zwolle, ede])).toEqual([5.665, 52.045, 6.083, 52.517]);
	expect(boundsOf([])).toBeNull();
});

test.for([
	["Tom de Wit", "TW"],
	["Cher", "C"],
	["  émile   zola ", "ÉZ"],
	["", ""],
])("the initials of %s", ([name, short]) => {
	expect(initials(name)).toBe(short);
});
