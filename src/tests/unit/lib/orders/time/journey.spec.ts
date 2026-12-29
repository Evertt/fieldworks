import { expect, test } from "vite-plus/test";

import {
	canUseUsual,
	revisedReturn,
	resolveJourney,
	type Journey,
} from "#lib/orders/time/journey.ts";
import { suggestReturn } from "#lib/orders/time/return.ts";

const day = Temporal.PlainDate.from("2026-03-26");
const first = { day, firstVisit: true, onlyVisit: true, previousVisit: false, nextCustomer: null };
const site = { id: 7, name: "Workshop", address: "Test 7", pinned: true };
const other = { ...site, id: 8, name: "Store", pinned: false };
const base = { id: 1, name: "West", address: "Test 1" };
const journey: Journey = {
	day,
	depots: [base, { ...base, id: 2, name: "East" }],
	trip: null,
	sites: [site, other],
	meetingId: null,
	ambiguous: false,
	previous: null,
};
const previous = { name: "Earlier", site, likely: true };
const trip = { startDepotId: 1, endDepotId: 1 };

test("a multi-site order needs a meeting point, even when only one site has a map pin", () => {
	expect(resolveJourney(journey, first, {}, null)).toMatchObject({
		destination: undefined,
		origin: undefined,
	});
	expect(resolveJourney({ ...journey, sites: [site] }, first, {}, null).destination).toEqual(site);
	const chosen = { ...journey, meetingId: 8 };
	expect(resolveJourney(chosen, first, {}, null).destination).toEqual(other);
	expect(resolveJourney(chosen, first, { siteId: 7 }, null).destination).toEqual(site);
});

test("a linked round trip reverses one leg until the engineer selects a different origin or end", () => {
	const linked = { ...journey, previous, trip };
	const auto = resolveJourney(linked, first, {}, 2);
	expect(auto).toMatchObject({ from: base, source: "trip", route: "same" });
	expect(suggestReturn({ route: auto.route })).toEqual({ on: true, copy: true });
	for (const origin of [2, "home", "other", "previous"] as const) {
		const manual = resolveJourney(linked, first, { origin }, 2);
		expect(manual).toMatchObject({ origin, source: "manual", route: "base" });
		expect(suggestReturn({ route: manual.route })).toEqual({ on: true, copy: false });
	}
	expect(resolveJourney(linked, first, { returnTo: "other" }, 2).route).toBeUndefined();
});

test("a usual depot needs a first visit, no conflicting stops, and a current depot", () => {
	expect(resolveJourney(journey, first, {}, 1).source).toBe("usual");
	expect(resolveJourney(journey, null, {}, 1).origin).toBeUndefined();
	expect(resolveJourney(journey, first, {}, 99).origin).toBeUndefined();
	const middle = { ...journey, trip: { startDepotId: null, endDepotId: null } };
	expect(resolveJourney(middle, first, {}, 1).origin).toBeUndefined();
	expect(resolveJourney({ ...journey, previous }, first, {}, 1).origin).toBe("previous");
	const gap = { ...journey, previous: { ...previous, likely: false } };
	expect(resolveJourney(gap, first, {}, 1).origin).toBeUndefined();
	expect(resolveJourney(gap, first, { origin: "previous" }, 1).from).toEqual(site);
});

test("an earlier customer rules out mirroring even when a stale day plan still shows one stop", () => {
	const fresh = { ...journey, previous };
	const inferred = suggestReturn({ travelDay: first, usualRoundTrip: canUseUsual(fresh, {}) });
	expect(inferred).toEqual({ on: false, copy: false });
	const choice = { origin: "previous" } as const;
	const updated = resolveJourney(fresh, first, choice, 1);
	expect(revisedReturn({ on: true, copy: true, minutes: 19 }, updated, choice, inferred)).toEqual({
		on: true,
		copy: false,
		minutes: 19,
	});
});

test("a matching phone pair needs current endpoints and yields to every manual correction", () => {
	const known = { ...journey, trip, meetingId: 7 };
	const observed = { from: { kind: "depot", id: 2 }, siteId: 7 } as const;
	expect(resolveJourney(known, first, {}, null, observed)).toMatchObject({
		origin: 2,
		route: "base",
		source: "phone",
	});
	expect(resolveJourney(known, first, { origin: "home" }, null, observed)).toMatchObject({
		origin: "home",
		source: "manual",
	});
	expect(resolveJourney(known, first, { siteId: 8 }, null, observed).source).toBe("trip");
	expect(resolveJourney(journey, first, {}, null, observed).origin).toBeUndefined();
	const prior = { from: { kind: "previous", id: 7 }, siteId: 7 } as const;
	expect(resolveJourney(known, first, {}, null, prior).source).toBe("trip");
	expect(resolveJourney({ ...known, previous }, first, {}, null, prior).origin).toBe("previous");
});
