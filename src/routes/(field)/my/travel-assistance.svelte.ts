import { watch } from "runed";
import { createContext, onDestroy } from "svelte";

import { currentDay, dayOf } from "#lib/dates.ts";

import { travelPlaces } from "./journey.remote.ts";
import { freshPair, pairLimit, sample, type BusinessMatch } from "./travel-sample.ts";

const [getTravel, provide] = createContext<ReturnType<typeof travelPreference>>();
export { getTravel };
export function provideTravel(owner: () => string | null | undefined) {
	provide(travelPreference(owner));
}

function travelPreference(owner: () => string | null | undefined) {
	const key = $derived(owner() ? "travel-fill:" + owner() : null);
	let enabled = $state(false);
	let denied = $state(false);
	let active: AbortController | undefined;
	let departure: { id: number; at: number; match: Promise<BusinessMatch | undefined> } | undefined;
	let pair = $state.raw<{
		id: number;
		from: { kind: "depot" | "previous"; id: number };
		siteId: number;
		elapsed: number;
	}>();
	let timer: ReturnType<typeof setTimeout> | undefined;

	function clear() {
		active?.abort();
		active = undefined;
		clearTimeout(timer);
		departure = undefined;
		pair = undefined;
	}
	onDestroy(clear);
	watch.pre(
		() => key,
		(k) => {
			clear();
			enabled = !!k && localStorage.getItem(k) === "yes";
			denied = false;
		},
	);
	function set(on: boolean) {
		clear();
		enabled = on;
		denied = false;
		if (!key) return;
		if (on) localStorage.setItem(key, "yes");
		else localStorage.removeItem(key);
	}
	function begin(id: number, action: "depart" | "start", available: boolean) {
		const account = owner();
		if (!available || !enabled || !account) return;
		const at = Date.now();
		if (action === "depart") {
			clear();
			active = new AbortController();
			timer = setTimeout(clear, pairLimit);
		}
		const prior = departure;
		if (!active) return;
		if (action === "start" && (!prior || prior.id !== id || !freshPair(prior.at, at))) {
			// A real stop elsewhere makes this departure unreliable.
			return (ok: boolean) => {
				if (ok && departure === prior) clear();
			};
		}
		const { signal } = active;
		let location: Geolocation;
		try {
			location = navigator.geolocation;
		} catch {
			clear();
			return;
		}
		const match = sample(
			location,
			() => travelPlaces({ orderId: id, action, owner: account }),
			() => {
				set(false);
				denied = true;
			},
			signal,
		);
		return (ok: boolean) => {
			if (signal.aborted || account !== owner()) return;
			if (!ok) {
				if (action === "depart") clear();
				return;
			}
			if (action === "depart") {
				departure = { id, at, match };
				return;
			}
			if (!prior) return;
			departure = undefined;
			void Promise.all([prior.match, match]).then(([from, to]) => {
				if (
					signal.aborted ||
					account !== owner() ||
					!from ||
					from.kind === "site" ||
					to?.kind !== "site"
				)
					return;
				clearTimeout(timer);
				pair = {
					id,
					from: { kind: from.kind, id: from.id },
					siteId: to.id,
					elapsed: at - prior.at,
				};
			});
		};
	}
	return {
		get enabled() {
			return enabled;
		},
		get denied() {
			return denied;
		},
		set,
		begin,
		match(
			id: number,
			{
				departedAt,
				startedAt,
			}: { departedAt: Temporal.Instant | null; startedAt: Temporal.Instant | null },
		) {
			if (
				!pair ||
				!startedAt ||
				!departedAt ||
				!dayOf(startedAt).equals(currentDay()) ||
				pair.id !== id ||
				Math.abs(pair.elapsed - (startedAt.epochMilliseconds - departedAt.epochMilliseconds)) >
					60_000
			)
				return;
			return pair;
		},
	};
}
