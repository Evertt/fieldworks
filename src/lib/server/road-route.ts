import * as v from "valibot";

import { isOneOf } from "#lib/one-of.ts";

interface Provider {
	source: "valhalla";
	url: string;
}

type Failure = "timeout" | "network" | "quota" | "no-route" | "http" | "invalid-response" | "ferry";

interface Point {
	latitude: number;
	longitude: number;
	/** Set only for a business pin approved by the server. All other points are private. */
	business?: boolean;
}

interface Leg {
	organizationId: string;
	from: Point;
	to: Point;
	mode: "auto" | "truck";
	departure?: Temporal.Instant;
}

interface Estimate {
	metres: number;
	seconds: number;
	source: Provider["source"];
	fetchedAt: Temporal.Instant;
}

function endpoint(provider: Provider | null) {
	if (!provider) return null;
	const url = URL.parse(provider.url);
	if (!url || url.search || url.hash || url.username || url.password) return null;
	const local =
		url.protocol === "http:" && isOneOf(["localhost", "127.0.0.1", "[::1]"], url.hostname);
	return local || url.protocol === "https:" ? { source: provider.source, url: url.href } : null;
}

const valid = ({ latitude, longitude }: Point) =>
	Number.isFinite(latitude) &&
	Math.abs(latitude) <= 90 &&
	Number.isFinite(longitude) &&
	Math.abs(longitude) <= 180;

const responseSchema = v.object({
	trip: v.object({
		status: v.literal(0),
		units: v.literal("kilometers"),
		summary: v.object({ length: v.number(), time: v.number(), has_ferry: v.optional(v.boolean()) }),
	}),
});

function routeBody({ from, to, mode, departure }: Leg) {
	// Valhalla expects the local time at the origin. This pilot covers Dutch departures.
	const local = departure?.toZonedDateTimeISO("Europe/Amsterdam").toPlainDateTime();
	return JSON.stringify({
		// Near the graph boundary the 35 km default can silently route to a different town.
		locations: [from, to].map(({ latitude, longitude }) => ({
			lat: latitude,
			lon: longitude,
			search_cutoff: 250,
		})),
		costing: mode,
		units: "kilometers",
		directions_type: "none",
		date_time: local && { type: 1, value: local.toString({ smallestUnit: "minute" }) },
	});
}

async function lookup(target: Provider, body: string): Promise<Estimate | Failure> {
	const signal = AbortSignal.timeout(2500);
	try {
		const response = await fetch(target.url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Cache-Control": "no-store",
				"X-Client-Id": "fieldworks",
			},
			cache: "no-store",
			redirect: "manual",
			signal,
			body,
		});
		if (response.status === 429) return "quota";
		if (!response.ok) {
			if (response.status === 400) {
				const error = v.safeParse(v.object({ error_code: v.number() }), await response.json());
				if (error.success && isOneOf([170, 171, 441, 442], error.output.error_code))
					return "no-route";
			}
			return "http";
		}
		const parsed = v.safeParse(responseSchema, await response.json());
		if (!parsed.success) return "invalid-response";
		const { length, time, has_ferry } = parsed.output.trip.summary;
		if (has_ferry) return "ferry";
		const metres = Math.round(length * 1000);
		const seconds = Math.round(time);
		if (
			!Number.isSafeInteger(metres) ||
			!Number.isSafeInteger(seconds) ||
			metres < 1 ||
			seconds < 1
		)
			return "invalid-response";
		return { metres, seconds, source: target.source, fetchedAt: Temporal.Now.instant() };
	} catch (error) {
		// Provider errors can contain private points. Report only fixed categories.
		if (signal.aborted) return "timeout";
		return error instanceof SyntaxError ? "invalid-response" : "network";
	}
}

/**
 * For resolved endpoints only. Call outside the transaction, independently of status and save.
 * On Workers instantiate per request so in-flight fetches stay in their own request context.
 */
export function roadRouter(provider: Provider | null, unavailable?: (reason: Failure) => void) {
	const target = endpoint(provider);
	// A Worker may cancel the request before finally. Never share its slots with another request.
	const active = new Map<string, number>();
	const pending = new Map<string, Promise<Estimate | null>>();
	const cache = new Map<string, { expires: number; estimate: Estimate }>();
	return async (leg: Leg): Promise<Estimate | null> => {
		const { organizationId, from, to } = leg;
		if (!target || !organizationId || !valid(from) || !valid(to)) return null;
		const body = routeBody(leg);
		const send = async () => {
			const running = active.get(organizationId) ?? 0;
			if (running >= 10) {
				unavailable?.("quota");
				return null;
			}
			active.set(organizationId, running + 1);
			try {
				const result = await lookup(target, body);
				if (typeof result !== "string") return result;
				unavailable?.(result);
				return null;
			} finally {
				const left = active.get(organizationId)! - 1;
				if (left) active.set(organizationId, left);
				else active.delete(organizationId);
			}
		};
		if (from.business !== true || to.business !== true) return send();

		// The body contains just the ordered pins, mode, local departure minute and fixed options.
		const key = JSON.stringify([organizationId, body]);
		const now = Date.now();
		// Insertion order is expiry order. Bound the cache even when every trip is different.
		for (const [id, entry] of cache) {
			if (entry.expires > now) break;
			cache.delete(id);
		}
		const hit = cache.get(key);
		if (hit) return hit.estimate;
		const running = pending.get(key);
		if (running) return running;
		const answer = send();
		pending.set(key, answer);
		try {
			const estimate = await answer;
			if (estimate) {
				if (cache.size >= 256) cache.delete(cache.keys().next().value!);
				cache.set(key, { expires: Date.now() + 5 * 60_000, estimate });
			}
			return estimate;
		} finally {
			pending.delete(key);
		}
	};
}
