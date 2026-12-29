import fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { undoOffers } from "#lib/components/undo/undo-offers.ts";

const offer = { token: "change", records: 1, runsFor: 30_000 };
const sent = { sentAt: 0 };

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(0);
});
afterEach(() => vi.useRealTimers());

test("an answer uses only the remaining time, including after reload", () => {
	const dismiss = vi.fn();
	const offers = undoOffers(dismiss);
	vi.setSystemTime(8_000);
	const change = offers.start(offer, sent)!;
	expect(change.until).toBe(30_000);
	vi.advanceTimersByTime(21_999);
	expect(offers.newest()).toBe(change);
	vi.advanceTimersByTime(1);
	expect(dismiss).toHaveBeenCalledWith(offer.token);
	expect(offers.newest()).toBeUndefined();
	expect(offers.undone(offer.token)).toBe(false);
	expect(offers.start(offer, { sentAt: Date.now() })).toBeUndefined();
});

test("after sleep neither a button nor a shortcut can use an expired offer", () => {
	const offers = undoOffers(vi.fn());
	const change = offers.start(offer, sent)!;
	vi.setSystemTime(30_000);
	expect(offers.newest()).toBeUndefined();
	expect(offers.begin(change)).toBe(false);
	expect(offers.start({ ...offer, token: "late" }, sent)).toBeUndefined();
});

test("the shell and command share one offer, even if the command answers while undoing", () => {
	const offers = undoOffers(vi.fn());
	const change = offers.start(offer, sent)!;
	const updates = () => [];
	expect(offers.start(offer, { sentAt: -1000, updates })).toBe(change);
	expect(change.until).toBe(30_000);
	expect(change.updates).toBe(updates);
	expect(offers.begin(change)).toBe(true);
	expect(offers.start(offer, sent)?.busy).toBe(true);
	expect(offers.begin(change)).toBe(false);
	offers.finish(change, true);
	expect(offers.undone(offer.token)).toBe(true);
	expect(offers.start(offer, sent)).toBeUndefined();
	expect(offers.newest()).toBeUndefined();
});

test("a failed request can retry only before expiry, and a refusal is final", () => {
	const offers = undoOffers(vi.fn());
	const older = offers.start({ ...offer, token: "older", runsFor: 20_000 }, sent)!;
	const newest = offers.start(offer, sent)!;
	newest.show = vi.fn();
	expect(offers.begin(newest)).toBe(true);
	expect(offers.newest()).toBe(older);
	offers.retry(newest);
	expect(offers.newest()).toBe(newest);
	expect(offers.begin(older)).toBe(true);
	offers.finish(older, false);
	expect(offers.start({ ...offer, token: "older" }, sent)).toBeUndefined();
	expect(offers.begin(newest)).toBe(true);
	vi.setSystemTime(newest.until);
	offers.retry(newest);
	expect(newest.show).toHaveBeenCalledOnce();
	expect(offers.newest()).toBeUndefined();
});

test("a retry after a duplicate answer is possible only for the time left on the original offer", () => {
	const age = fc.integer({ min: 0, max: offer.runsFor - 1 });
	const delay = fc.integer({ min: 0, max: offer.runsFor });
	fc.assert(
		fc.property(age, delay, (elapsed, wait) => {
			vi.clearAllTimers();
			vi.setSystemTime(0);
			const offers = undoOffers(() => {});
			const change = offers.start(offer, { sentAt: -elapsed })!;
			expect(offers.begin(change)).toBe(true);
			const left = offer.runsFor - elapsed;
			// The shell reports the same deadline while the first request is in flight.
			offers.start({ ...offer, runsFor: left }, sent);
			expect(offers.newest()).toBeUndefined();
			vi.advanceTimersByTime(wait);
			offers.retry(change);
			const live = wait < left;
			expect(offers.newest()).toBe(live ? change : undefined);
			expect(offers.begin(change)).toBe(live);
			if (live) offers.finish(change, true);
			expect(offers.undone(offer.token)).toBe(live);
			expect(offers.start(offer, { sentAt: Date.now() })).toBeUndefined();
		}),
		{
			examples: [
				[0, 29999],
				[1000, 29000],
				[29999, 2],
			],
		},
	);
});
