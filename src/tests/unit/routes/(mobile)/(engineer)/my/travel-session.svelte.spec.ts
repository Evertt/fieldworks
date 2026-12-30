import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { render } from "vitest-browser-svelte";

import { currentDay, startOfDay } from "#lib/dates.ts";
import type { getTravel } from "#routes/(mobile)/(engineer)/my/travel-assistance.svelte.ts";

import Harness from "./travel-session.test-harness.svelte";

vi.mock("#routes/(mobile)/(engineer)/my/journey.remote.ts", () => ({
	travelPlaces: async ({ action }: { action: string }) => [
		{ kind: action === "depart" ? "depot" : "site", id: 2, latitude: 52, longitude: 5 },
	],
}));

let travel: ReturnType<typeof getTravel>;
const instant = startOfDay(currentDay()).add({ hours: 9 });
const visit = { departedAt: instant, startedAt: instant.add({ minutes: 20 }) };
const success = () =>
	({
		timestamp: Date.now(),
		coords: { latitude: 52, longitude: 5, accuracy: 10 },
	}) as GeolocationPosition;
const geo = vi.fn((callback: PositionCallback) => callback(success()));
async function start() {
	vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
	vi.setSystemTime(instant.epochMilliseconds + 120_000);
	vi.spyOn(navigator.geolocation, "getCurrentPosition").mockImplementation(geo);
	const view = render(Harness, {
		owner: "test-driver",
		connect: (c) => {
			travel = c;
		},
	});
	await tick();
	travel.set(true);
	travel.begin(1, "depart", true)?.(true);
	await vi.advanceTimersByTimeAsync(20 * 60_000);
	return view;
}
afterEach(() => {
	localStorage.removeItem("travel-fill:test-driver");
	vi.restoreAllMocks();
	vi.useRealTimers();
	geo.mockClear();
});

test("refusing permission after the sample deadline turns off the next request", async () => {
	let refuse: PositionErrorCallback | null | undefined;
	geo.mockImplementationOnce((_, error?: PositionErrorCallback | null) => {
		refuse = error;
	});
	await start();
	refuse?.({ code: 1 } as GeolocationPositionError);
	expect(travel.enabled).toBe(false);
	expect(travel.denied).toBe(true);
	expect(localStorage.getItem("travel-fill:test-driver")).toBeNull();
	travel.begin(1, "start", true)?.(true);
	expect(geo).toHaveBeenCalledOnce();
});

test("a failed start can be retried, a saved pair survives long work but requires both real actions", async () => {
	await start();
	travel.begin(1, "start", true)?.(false);
	travel.begin(1, "start", true)?.(true);
	await vi.advanceTimersByTimeAsync(4 * 60 * 60_000);
	expect(travel.match(1, visit)?.from).toEqual({ kind: "depot", id: 2 });
	expect(travel.match(1, { ...visit, departedAt: null })).toBeUndefined();
	expect(travel.match(1, { ...visit, startedAt: instant.add({ minutes: 30 }) })).toBeUndefined();
	expect(travel.match(2, visit)).toBeUndefined();
	travel.set(false);
	expect(travel.match(1, visit)).toBeUndefined();
});
for (const scenario of ["expiry", "detour", "account", "setting"])
	test(scenario + " cancels the outstanding departure", async () => {
		const view = await start();
		if (scenario === "detour") travel.begin(2, "start", true)?.(true);
		if (scenario === "expiry") await vi.advanceTimersByTimeAsync(4 * 60 * 60_000);
		if (scenario === "account") await view.rerender({ owner: "new-tenant" });
		if (scenario === "setting") travel.set(false);
		travel.begin(1, "start", true)?.(true);
		await vi.advanceTimersByTimeAsync(1);
		expect(geo).toHaveBeenCalledTimes(1);
		expect(travel.match(1, visit)).toBeUndefined();
	});
