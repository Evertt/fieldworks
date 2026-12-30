import { afterEach, expect, test, vi } from "vite-plus/test";

import {
	freshPair,
	nearestBusiness,
	pairLimit,
	sample,
} from "#routes/(mobile)/(engineer)/my/travel-sample.ts";

const place = { kind: "depot", id: 2, latitude: 52, longitude: 5 } as const;
function fix(accuracy = 10, timestamp = Date.now()) {
	return {
		coords: { accuracy, latitude: 52.000011, longitude: 5.000012 },
		timestamp,
	} as GeolocationPosition;
}
const device = (getCurrentPosition: Geolocation["getCurrentPosition"]) =>
	({ getCurrentPosition }) as Geolocation;
afterEach(() => {
	vi.useRealTimers();
});

test("a single nearby place returns only a business reference, never a private pin", () => {
	const now = Date.now();
	expect(nearestBusiness(fix(), [place], now)).toEqual({ kind: "depot", id: 2 });
	expect(nearestBusiness(fix(), [place, { ...place, id: 3 }], now)).toBeUndefined();
	expect(nearestBusiness(fix(), [{ ...place, latitude: 52.002 }], now)).toBeUndefined();
	expect(nearestBusiness(fix(500), [place], now)).toBeUndefined();
	expect(nearestBusiness(fix(10, now - 30001), [place], now)).toBeUndefined();
});

test("one request per intentional action and no lookup without location support", async () => {
	const denied = vi.fn();
	const pins = vi.fn(async () => [place]);
	const { signal } = new AbortController();
	expect(await sample(undefined, pins, denied, signal)).toBeUndefined();
	expect(pins).not.toHaveBeenCalled();
	const read = vi.fn((success: PositionCallback) => success(fix()));
	expect(await sample(device(read), pins, denied, signal)).toEqual({ kind: "depot", id: 2 });
	expect(read).toHaveBeenCalledTimes(1);
	expect(pins).toHaveBeenCalledTimes(1);
	for (const code of [1, 2, 3])
		expect(
			await sample(
				device((_, error) => error?.({ code } as GeolocationPositionError)),
				pins,
				denied,
				signal,
			),
		).toBeUndefined();
	expect(denied).toHaveBeenCalledTimes(1);
	expect(
		await sample(
			device(read),
			async () => {
				throw new Error("offline");
			},
			denied,
			signal,
		),
	).toBeUndefined();
});

test("a refusal never enters the Android WebView and a late grant never samples", async () => {
	vi.useFakeTimers();
	const read = vi.fn((success: PositionCallback) => success(fix()));
	const pins = vi.fn(async () => [place]);
	const denied = vi.fn();
	const { signal } = new AbortController();
	for (const access of ["denied", "approximate", "precise"] as const) {
		const answer = Promise.withResolvers<typeof access>();
		const result = sample(device(read), pins, denied, signal, () => answer.promise);
		await vi.advanceTimersByTimeAsync(15_000);
		answer.resolve(access);
		expect(await result).toBeUndefined();
	}
	expect(denied).toHaveBeenCalledTimes(2);
	expect(read).not.toHaveBeenCalled();
	expect(pins).not.toHaveBeenCalled();
	expect(await sample(device(read), pins, denied, signal, async () => "precise" as const)).toEqual({
		kind: "depot",
		id: 2,
	});
});

test("changing accounts while Android asks cannot capture a fix or change the next account's preference", async () => {
	const read = vi.fn();
	const pins = vi.fn(async () => [place]);
	const denied = vi.fn();
	for (const access of ["denied", "precise"] as const) {
		const account = new AbortController();
		const answer = Promise.withResolvers<typeof access>();
		const result = sample(device(read), pins, denied, account.signal, () => answer.promise);
		account.abort();
		answer.resolve(access);
		expect(await result).toBeUndefined();
	}
	expect(denied).not.toHaveBeenCalled();
	expect(read).not.toHaveBeenCalled();
	expect(pins).not.toHaveBeenCalled();
});

test("cancellation, late responses and the four-hour trip limit", async () => {
	vi.useFakeTimers();
	const then = Date.now();
	const cancel = new AbortController();
	const blocked = () => new Promise<never>(() => {});
	const denied = vi.fn();
	const pending = sample(
		device((success) => success(fix())),
		blocked,
		denied,
		cancel.signal,
	);
	cancel.abort();
	expect(await pending).toBeUndefined();
	let late: PositionErrorCallback | null | undefined;
	const stale = sample(
		device((_, error) => {
			late = error;
		}),
		async () => [place],
		denied,
		new AbortController().signal,
	);
	await vi.advanceTimersByTimeAsync(12000);
	expect(await stale).toBeUndefined();
	late?.({ code: 1 } as GeolocationPositionError);
	expect(denied).toHaveBeenCalledOnce();
	const cancelled = new AbortController();
	const previous = sample(
		device((_, error) => {
			late = error;
		}),
		async () => [place],
		denied,
		cancelled.signal,
	);
	cancelled.abort();
	expect(await previous).toBeUndefined();
	late?.({ code: 1 } as GeolocationPositionError);
	expect(denied).toHaveBeenCalledOnce();
	vi.setSystemTime(then + pairLimit);
	expect(freshPair(then, Date.now())).toBe(true);
	vi.advanceTimersByTime(1);
	expect(freshPair(then, Date.now())).toBe(false);
	expect(freshPair(Date.now(), then)).toBe(false);
});
