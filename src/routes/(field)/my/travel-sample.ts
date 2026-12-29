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

/** No background subscription. Start both requests in the user gesture, then forget
 * the location even if permission or a business lookup takes too long. */
export function sample(
	location: Geolocation | undefined,
	places: () => PromiseLike<readonly Pin[]>,
	denied: () => void,
	signal: AbortSignal,
) {
	return new Promise<BusinessMatch | undefined>((resolve) => {
		if (!location || signal.aborted) return resolve(undefined);
		let fix: Fix | undefined;
		let pins: readonly Pin[] | undefined;
		let done = false;
		const deadline = setTimeout(stop, 12000);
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
					if (done) return;
					stop();
					if (error.code === 1) denied();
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
