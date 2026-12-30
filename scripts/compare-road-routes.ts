import "temporal-polyfill/global";
import { setTimeout as pause } from "node:timers/promises";

import { roadRouter } from "../src/lib/server/road-route.ts";

// Fixed public roads only. © OpenStreetMap contributors, ODbL. See field-assistance-routing.md.
const point = (latitude: number, longitude: number) => ({ latitude, longitude, business: true });
const north = point(51.91252, 4.48112);
const south = point(51.906545, 4.488637);
const east = point(51.91621, 4.47954);
const west = point(51.91522, 4.47558);
const approach = point(51.92193, 4.42942);
const cases = [
	["river southbound", north, south],
	["river northbound", south, north],
	["one-way forward", east, west],
	["one-way reverse", west, east],
	["estate west", approach, point(51.93444, 4.41199)],
	["estate east", approach, point(51.9338, 4.42143)],
] as const;

const target = process.argv[2] ?? "local";
if (target !== "local" && target !== "demo") throw new Error("Choose local or demo.");
const url =
	target === "local" ? "http://127.0.0.1:18002/route" : "https://valhalla1.openstreetmap.de/route";

let reason = "";
const route = roadRouter({ source: "valhalla", url }, (failure) => {
	reason = failure;
});
for (const [name, from, to] of cases) {
	reason = "";
	const result = await route({ organizationId: "fixture", from, to, mode: "auto" });
	if (!result) {
		console.error(target, name, reason || "unavailable");
		process.exitCode = 1;
		if (reason === "quota" || reason === "http") break;
	} else {
		console.log(target, name, result.metres, "m", result.seconds, "s");
	}
	if (target === "demo") await pause(1500);
}
