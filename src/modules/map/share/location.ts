/** Where this device is. */
import { locationPermission } from "#lib/location-permission.ts";

import type { Place } from "../place.ts";

/** Asks the device where it is, which asks the user the first time. Null when it won't or can't say. */
export async function whereabouts() {
	const permission = locationPermission();
	if (permission) {
		const access = await permission.catch(() => null);
		if (access === "approximate") {
			const { invoke } = await import("@tauri-apps/api/core");
			return invoke<Place | null>("approximate_position").catch(() => null);
		}
		if (access !== "precise") return null;
	}
	return new Promise<Place | null>((resolve) => {
		if (!("geolocation" in navigator)) return resolve(null);
		navigator.geolocation.getCurrentPosition(
			({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
			() => resolve(null),
			// Near enough for a map of the day, and quick: a place of a minute ago will do.
			{ enableHighAccuracy: false, maximumAge: 60_000, timeout: 15_000 },
		);
	});
}
