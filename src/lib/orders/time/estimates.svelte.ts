import { resource } from "runed";

interface RouteInput {
	owner: string;
	orderId: number;
	day: Temporal.PlainDate;
	siteId: number;
	origin?: number | "previous";
	previousSiteId?: number;
	returnTo?: number;
}

interface Estimate {
	metres: number;
	seconds: number | null;
	source: "road" | "history";
}

export type EstimateJourney = (input: RouteInput) => PromiseLike<{
	outbound: Estimate | null;
	back: Estimate | null;
	outboundKey: string | null;
	backKey: string | null;
}>;

/** Each leg can arrive, fail or be changed without disturbing the other one.
 * The local request key includes the dialog opening. Only the server-issued key
 * for the leg actually typed into can accompany a manual distance on save. */
export function legEstimate(
	side: "outbound" | "back",
	opening: () => string,
	request: () => RouteInput | undefined,
	estimate: () => EstimateJourney | undefined,
) {
	const input = $derived(request());
	const key = $derived(input && JSON.stringify([opening(), input]));
	const result = resource(
		() => key,
		async (key, _, { signal }) => {
			const lookup = estimate();
			if (!key || !input || !lookup) return;
			const answer = await Promise.resolve(lookup(input)).catch(() => null);
			signal.throwIfAborted();
			return {
				key,
				estimate: answer?.[side],
				businessKey: side === "outbound" ? answer?.outboundKey : answer?.backKey,
			};
		},
	);
	const current = $derived(result.current?.key === key ? result.current : undefined);
	const leg = $derived(current?.estimate);
	let typedFor = $state<string>();
	return {
		get pending() {
			return !!key && !current && !result.error;
		},
		get minutes() {
			return leg?.seconds ? Math.max(1, Math.round(leg.seconds / 60)) : undefined;
		},
		get distance() {
			return leg ? Math.round(leg.metres / 1000) : undefined;
		},
		get source() {
			return leg?.source;
		},
		typed() {
			typedFor = key;
		},
		forget() {
			typedFor = undefined;
		},
		get manualKey() {
			return typedFor === key ? (current?.businessKey ?? undefined) : undefined;
		},
	};
}
