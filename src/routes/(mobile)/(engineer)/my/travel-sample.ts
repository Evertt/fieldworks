import { locationPermission } from "#lib/location-permission.ts";

/** A precise fix stays inside this calculation. The result names a business place only. */
export type BusinessMatch = { kind: "depot" | "previous" | "site"; id: number };
export type Pin = BusinessMatch & { latitude: number; longitude: number };
type Fix = Pick<GeolocationPosition, "timestamp" | "coords">;

export const pairLimit = 4 * 60 * 60 * 1000;

export function nearestBusiness(
	fix: Fix,
	pins: readonly Pin[],
	now: number,
): BusinessMatch | undefined {
	const { latitude, longitude, accuracy } = fix.coords;
	if (
		!Number.isFinite(accuracy) ||
		accuracy <= 0 ||
		accuracy > 60 ||
		Math.abs(now - fix.timestamp) > 30000
	)
		return;
	const rad = Math.PI / 180;
	const nearby = pins.filter((point) => {
		const y = (point.latitude - latitude) * rad;
		const x = (point.longitude - longitude) * rad * Math.cos(latitude * rad);
		return Math.hypot(x, y) * 6371000 <= 100;
	});
	if (nearby.length !== 1) return;
	const [{ kind, id }] = nearby;
	return { kind, id };
}
export function freshPair(departure: number, arrival: number) {
	return arrival > departure && arrival - departure <= pairLimit;
}

const sampleWindow = 12_000;

/** No background subscription. Only use a fresh sample from the initiating action. */
export async function sample(
	location: Geolocation | undefined,
	places: () => PromiseLike<readonly Pin[]>,
	denied: () => void,
	signal: AbortSignal,
	requestPermission = locationPermission,
) {
	if (!location || signal.aborted) return;
	const requested = Date.now();
	const permission = requestPermission();
	if (permission) {
		const access = await permission.catch(() => null);
		if (signal.aborted) return;
		if (access !== "precise") {
			denied();
			return;
		}
	}
	const remaining = sampleWindow - (Date.now() - requested);
	if (remaining <= 0) return;
	return new Promise<BusinessMatch | undefined>((resolve) => {
		let fix: Fix | undefined;
		let pins: readonly Pin[] | undefined;
		let done = false;
		const deadline = setTimeout(stop, remaining);
		signal.addEventListener("abort", stop, { once: true });
		function stop() {
			if (done) return;
			done = true;
			clearTimeout(deadline);
			signal.removeEventListener("abort", stop);
			const result = fix && pins ? nearestBusiness(fix, pins, Date.now()) : undefined;
			fix = undefined;
			pins = undefined;
			resolve(result);
		}
		try {
			location.getCurrentPosition(
				(value) => {
					if (done) return;
					fix = value;
					if (pins) stop();
				},
				(error) => {
					stop();
					// The permission sheet can outlive the sample. Respect a refusal even then,
					// unless the engineer has switched accounts or cancelled this trip.
					if (error.code === 1 && !signal.aborted) denied();
				},
				{ enableHighAccuracy: true, maximumAge: 0, timeout: 10000 },
			);
			void Promise.resolve(places()).then((data) => {
				if (done) return;
				pins = data;
				if (fix) stop();
			}, stop);
		} catch {
			stop();
		}
	});
}
