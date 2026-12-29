import { afterEach, expect, test, vi } from "vite-plus/test";

import { roadRouter } from "#lib/server/road-route.ts";

const from = { latitude: 52.1, longitude: 5.1, business: true, name: "Depot" };
const to = { latitude: 52.2, longitude: 5.2, business: true, name: "Customer" };
const leg = { organizationId: "north", from, to, mode: "auto" } as const;
const provider = { source: "valhalla", url: "http://localhost:8002/route" } as const;

const trip = { status: 0, units: "kilometers", summary: { length: 14.123, time: 915.7 } };

/** A two-way road fixture with a longer drive back. No live traffic in tests. */
function fakeRouter() {
	const post = vi.fn((_url: string, init: RequestInit & { body: string }) => {
		const { locations } = JSON.parse(init.body);
		const outbound = locations[0].lat === from.latitude;
		const summary = outbound ? trip.summary : { length: 16, time: 1020 };
		return Promise.resolve(Response.json({ trip: { ...trip, summary } }));
	});
	vi.stubGlobal("fetch", post);
	return post;
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

test("posts only the pins and routing options, returns the road summary in metres and seconds", async () => {
	const post = fakeRouter();
	const route = roadRouter(provider);
	const departure = Temporal.Instant.from("2026-07-12T06:35:12Z");
	const result = await route({ ...leg, departure });
	expect(result).toEqual({
		metres: 14123,
		seconds: 916,
		source: "valhalla",
		fetchedAt: expect.any(Temporal.Instant),
	});
	const [url, init] = post.mock.calls[0];
	expect(url).toBe(provider.url);
	expect(init).toMatchObject({ method: "POST", cache: "no-store", redirect: "manual" });
	expect(init.headers).toEqual({
		"Content-Type": "application/json",
		"Cache-Control": "no-store",
		"X-Client-Id": "fieldworks",
	});
	expect(JSON.parse(init.body)).toEqual({
		locations: [
			{ lat: 52.1, lon: 5.1, search_cutoff: 250 },
			{ lat: 52.2, lon: 5.2, search_cutoff: 250 },
		],
		costing: "auto",
		units: "kilometers",
		directions_type: "none",
		date_time: { type: 1, value: "2026-07-12T08:35" },
	});
});

test("coalesces business requests, keeps original freshness for five minutes and separates direction, pin, tenant and mode", async () => {
	vi.useFakeTimers({ toFake: ["Date"] });
	const post = fakeRouter();
	const route = roadRouter(provider);
	const [first, second] = await Promise.all([route(leg), route(leg)]);
	expect(first).toMatchObject({ metres: 14123 });
	expect(second).toEqual(first);
	vi.advanceTimersByTime(299_999);
	expect(await route(leg)).toEqual(first);
	expect(post).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(1);
	await route(leg);
	expect(post).toHaveBeenCalledTimes(2);
	expect(await route({ ...leg, from: to, to: from })).toMatchObject({ metres: 16000 });
	await route({ ...leg, to: { ...to, longitude: 5.20001 } });
	await route({ ...leg, organizationId: "south" });
	await route({ ...leg, mode: "truck" });
	expect(post).toHaveBeenCalledTimes(6);
});

test("matches the local departure minute sent in winter", async () => {
	const post = fakeRouter();
	const route = roadRouter(provider);
	const departure = Temporal.Instant.from("2026-12-29T08:15Z");
	await route(leg);
	await route({ ...leg, departure: departure.add({ seconds: 59 }) });
	await route({ ...leg, departure });
	await route({ ...leg, departure: departure.add({ minutes: 1 }) });
	expect(post.mock.calls.map(([, init]) => JSON.parse(init.body).date_time?.value)).toEqual([
		undefined,
		"2026-12-29T09:15",
		"2026-12-29T09:16",
	]);
});

test("a private point on either side bypasses cached and pending business lookups", async () => {
	const post = fakeRouter();
	const route = roadRouter(provider);
	const home = { ...leg, from: { latitude: from.latitude, longitude: from.longitude } };
	await Promise.all([route(leg), route(home), route(home)]);
	await route(home);
	await route({ ...leg, to: { ...to, business: false } });
	expect(post).toHaveBeenCalledTimes(5);
	for (const [url, init] of post.mock.calls) {
		expect(url).toBe(provider.url);
		expect(init).toMatchObject({ method: "POST", cache: "no-store", redirect: "manual" });
		expect(new Headers(init.headers).get("cache-control")).toBe("no-store");
	}
});

test("missing or unsafe configuration and invalid pins never send a request", async () => {
	const post = fakeRouter();
	expect(await roadRouter(null)(leg)).toBeNull();

	for (const url of [
		"",
		"http://router.example/route",
		"https://user:secret@router.example/route",
		"https://router.example/route?key=secret",
	]) {
		expect(await roadRouter({ ...provider, url })(leg)).toBeNull();
	}
	const route = roadRouter(provider);
	expect(await route({ ...leg, from: { ...from, latitude: NaN } })).toBeNull();
	expect(await route({ ...leg, to: { ...to, longitude: 181 } })).toBeNull();
	expect(post).not.toHaveBeenCalled();
});

test("quota, no route, redirects, malformed results and network errors leave no cached estimate", async () => {
	const post = fakeRouter();
	const reasons: string[] = [];
	const route = roadRouter(provider, (reason) => reasons.push(reason));
	for (const response of [
		new Response(null, { status: 429 }),
		Response.json({ error_code: 171 }, { status: 400 }),
		Response.json({ error_code: 442 }, { status: 400 }),
		Response.redirect("https://elsewhere.example/"),
		Response.json({ trip: { ...trip, summary: { ...trip.summary, has_ferry: true } } }),
		new Response("invalid JSON"),
		Response.json({ trip: { ...trip, status: 1 } }),
		Response.json({ trip: { ...trip, units: "miles" } }),
		Response.json({ trip: { ...trip, summary: { length: "14", time: 300 } } }),
		Response.json({ trip: { ...trip, summary: { length: 0, time: 0 } } }),
		Response.json({ trip: { ...trip, summary: { length: 10, time: -5 } } }),
	]) {
		post.mockResolvedValueOnce(response);
		expect(await route(leg)).toBeNull();
	}
	post.mockRejectedValueOnce(new Error("network error"));
	expect(await route(leg)).toBeNull();
	expect(await route(leg)).toMatchObject({ metres: 14123 });
	expect(reasons).toEqual([
		"quota",
		"no-route",
		"no-route",
		"http",
		"ferry",
		...Array(6).fill("invalid-response"),
		"network",
	]);
});

test("a slow route is aborted and a later request can retry", async () => {
	const controller = new AbortController();
	const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(controller.signal);
	const post = fakeRouter();
	post.mockImplementationOnce(
		(_url, init) =>
			new Promise((_resolve, reject) => {
				init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
			}),
	);
	const unavailable = vi.fn();
	const route = roadRouter(provider, unavailable);
	const waiting = route(leg);
	expect(timeout).toHaveBeenCalledWith(2500);
	controller.abort();
	expect(await waiting).toBeNull();
	expect(unavailable).toHaveBeenCalledWith("timeout");
	expect(await route(leg)).toMatchObject({ metres: 14123 });
});

test("ten active lookups per tenant per router, with capacity restored after failures", async () => {
	const post = fakeRouter();
	const wait = Promise.withResolvers<void>();
	post.mockImplementation(async () => {
		await wait.promise;
		throw new Error("offline");
	});
	const route = roadRouter(provider);
	const pending = Array.from({ length: 10 }, (_, index) =>
		route({ ...leg, to: { ...to, latitude: to.latitude + index } }),
	);
	const duplicate = route(leg);
	expect(await route({ ...leg, mode: "truck" })).toBeNull();
	const other = route({ ...leg, organizationId: "south" });
	const isolated = roadRouter(provider)(leg);
	expect(post).toHaveBeenCalledTimes(12);
	wait.resolve();
	await Promise.all([...pending, duplicate, other, isolated]);
	post.mockResolvedValueOnce(Response.json({ trip }));
	expect(await route(leg)).toMatchObject({ metres: 14123 });
});
