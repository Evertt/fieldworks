import { expect, test } from "vite-plus/test";

import { placeOf } from "./people.ts";

const nowhere = { latitude: null, longitude: null };

test.for([
	["in degrees", { lat: "52.1", lon: "-5.6" }, { latitude: 52.1, longitude: -5.6 }],
	["Greenwich", { lat: "51.48", lon: "0" }, { latitude: 51.48, longitude: 0 }],
	["an address its lookup didn't know", { lat: "0", lon: "0" }, nowhere],
	["none", { lat: "", lon: "" }, nowhere],
	["half of one", { lat: "52.1", lon: "" }, nowhere],
	["an export from before the map", {}, nowhere],
	["off the globe", { lat: "95", lon: "5" }, nowhere],
] as const)("an address's place: %s", ([, row, place]) => {
	expect(placeOf(row)).toEqual(place);
});
