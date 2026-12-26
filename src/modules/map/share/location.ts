/** Where this device is. */
import type { Place } from "../place.ts";

/** Asks the device where it is, which asks the user the first time. Null when it won't or can't say. */
export const whereabouts = () =>
	new Promise<Place | null>((resolve) => {
		if (!("geolocation" in navigator)) return resolve(null);
		navigator.geolocation.getCurrentPosition(
			({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
			() => resolve(null),
			// Near enough for a map of the day, and quick: a place of a minute ago will do.
			{ enableHighAccuracy: false, maximumAge: 60_000, timeout: 15_000 },
		);
	});
