/** Places on the map, in degrees, and what's drawn at them. */
import { numberIn } from "#lib/schema.ts";

export interface Place {
	latitude: number;
	longitude: number;
}

/** A place as the browser sends it. */
export const placeFields = {
	latitude: numberIn({ min: -90, max: 90 }),
	longitude: numberIn({ min: -180, max: 180 }),
};

/** Something with a place, or without one yet. */
type Placed = { [K in keyof Place]: number | null };

export const isPlaced = <T extends Placed>(at: T | null | undefined): at is T & Place =>
	at?.latitude != null && at.longitude != null;

/**
 * The jobs by where they are, in their order: those at one site, or at sites with the same place,
 * share a pin. The jobs whose site has no place yet are left out.
 */
export function pinsOf<T extends { site: Placed | null }>(jobs: readonly T[]) {
	const pins = new Map<string, { key: string; place: Place; jobs: T[] }>();
	for (const job of jobs) {
		if (!isPlaced(job.site)) continue;
		const { latitude, longitude } = job.site;
		const key = `${latitude},${longitude}`;
		const pin = pins.get(key) ?? { key, place: { latitude, longitude }, jobs: [] };
		pin.jobs.push(job);
		pins.set(key, pin);
	}
	return [...pins.values()];
}

/** The box around the places, as `[west, south, east, north]`, or null without any. */
export function boundsOf(places: readonly Place[]): [number, number, number, number] | null {
	if (!places.length) return null;
	const across = places.map((place) => place.longitude);
	const up = places.map((place) => place.latitude);
	return [Math.min(...across), Math.min(...up), Math.max(...across), Math.max(...up)];
}

/** Someone's initials, for a pin: the first letters of their first and last name. */
export function initials(name: string) {
	const words = name.trim().split(/\s+/);
	const [first = "", last = ""] = [words[0], words.length > 1 ? words.at(-1) : ""];
	return ([...first].slice(0, 1).join("") + [...last!].slice(0, 1).join("")).toUpperCase();
}
