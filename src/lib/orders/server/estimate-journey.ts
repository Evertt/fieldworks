import { TRAVEL_HISTORY_TENANTS, VALHALLA_TENANTS, VALHALLA_URL } from "$app/env/private";

import { currentDay } from "#lib/dates.ts";
import { currentTenant, engineerOrderNotFound, noteOwner } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { Refused } from "#lib/server/refused.ts";
import { roadRouter } from "#lib/server/road-route.ts";

import { historicalDistance } from "./distance-history.ts";
import { journeyLegs, type JourneySelection } from "./journey.ts";

const routing = () => VALHALLA_URL && VALHALLA_TENANTS.includes(currentTenant().organizationId);
const history = () => TRAVEL_HISTORY_TENANTS.includes(currentTenant().organizationId);
export const estimatesEnabled = () => !!routing() || history();

type Router = ReturnType<typeof roadRouter>;
type Leg = NonNullable<Awaited<ReturnType<typeof journeyLegs>>>["outbound"];
let shared: Router | undefined;

/** The engineer simply gets no estimate, so only the log tells that the router is down. */
const logFailure: Parameters<typeof roadRouter>[1] = (reason) => {
	// The router's answer about a route, not a fault.
	if (reason === "no-route" || reason === "ferry") return;
	console.error("A road route couldn't be looked up:", reason);
};

function router() {
	if (!VALHALLA_URL || !routing()) return;
	const provider = { source: "valhalla", url: VALHALLA_URL } as const;
	// Worker requests cannot share in-flight I/O. Node reuses the bounded business cache.
	if (globalThis.durableRequests) return roadRouter(provider, logFailure);
	return (shared ??= roadRouter(provider, logFailure));
}

async function route(leg: Leg, lookup?: Router) {
	if (!leg || !lookup) return null;
	const { from, to } = leg;
	if (
		from.latitude === null ||
		from.longitude === null ||
		to.latitude === null ||
		to.longitude === null
	)
		return null;
	return lookup({
		organizationId: currentTenant().organizationId,
		from: { latitude: from.latitude, longitude: from.longitude, business: true },
		to: { latitude: to.latitude, longitude: to.longitude, business: true },
		mode: "auto",
	});
}

async function proposal(leg: Leg, road: Awaited<ReturnType<Router>>) {
	if (!leg) return null;
	if (road && routing())
		return { metres: road.metres, seconds: road.seconds, source: "road" as const };
	const km = history() ? await historicalDistance(leg.key) : null;
	return km === null ? null : { metres: km * 1000, seconds: null, source: "history" as const };
}

/** Resolve again after external I/O. A moved pin or lost assignment invalidates a late answer. */
export async function proposeJourney(
	input: JourneySelection & { owner: string; day: Temporal.PlainDate },
) {
	const resolve = () =>
		db.transaction(async (tx) => {
			if (input.owner !== noteOwner() || !input.day.equals(currentDay()))
				throw new Refused(m.common_save_changed());
			const legs = await journeyLegs(tx, input);
			if (!legs) engineerOrderNotFound({ id: input.orderId });
			return legs;
		});
	const { outbound, back } = await resolve();
	const lookup = router();
	const [outward, returning] = await Promise.all([route(outbound, lookup), route(back, lookup)]);
	const fresh = lookup ? await resolve() : { outbound, back };
	const first = fresh.outbound?.key === outbound?.key ? outbound : null;
	const last = fresh.back?.key === back?.key ? back : null;
	return {
		outbound: await proposal(first, outward),
		back: await proposal(last, returning),
		outboundKey: history() ? (first?.key ?? null) : null,
		backKey: history() ? (last?.key ?? null) : null,
	};
}
