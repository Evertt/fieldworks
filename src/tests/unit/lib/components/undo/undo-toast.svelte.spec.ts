/**
 * A change's toast with Undo (`undo-toast.ts`) and Ctrl/Cmd+Z (`undo-shortcut.svelte`): how long it
 * offers Undo, that an offer is used once, what it says can't be undone, and the offers a reload
 * shows again.
 */
import { error } from "@sveltejs/kit";
import { toast } from "svelte-sonner";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { UNDO_SECONDS, type UndoOffer } from "#lib/activity/undo.ts";
import type { BulkResult } from "#lib/components/data-table/bulk-actions.ts";
import {
	provideUndo,
	showOpenOffers,
	toastBulkResult,
	toastChange,
	undoNewest,
} from "#lib/components/undo/undo-toast.ts";
import type { SubjectLink } from "#lib/server/activity/index.ts";

import Harness from "./undo-toast.test-harness.svelte";

type Answer = BulkResult & { link?: SubjectLink };
const undone = (result: Partial<Answer> = {}): Answer => ({
	done: 1,
	skipped: [],
	missing: 0,
	...result,
});

/** What the undo command answers next, and the tokens and updates it was sent. */
let answer: () => Promise<Answer>;
const sent = vi.fn<(token: string) => void>();
const updated = vi.fn<(...updates: unknown[]) => void>();

let made = 0;
/** An offer that runs for `seconds` from when its request reached the server. */
const offer = ({ records = 1, seconds = UNDO_SECONDS } = {}): UndoOffer => ({
	token: `token-${++made}`,
	records,
	runsFor: seconds * 1000,
});
/** Toasts a change whose command was sent just now. */
const changed = (
	message: string,
	change: UndoOffer | undefined,
	options: Partial<Parameters<typeof toastChange>[2]> = {},
) => toastChange(message, change, { sentAt: Date.now(), ...options });

const undoButton = () => page.getByRole("button", { name: "Undo" });
/** An element, once it shows. */
async function shown(locator: ReturnType<typeof page.getByRole>) {
	await expect.element(locator).toBeInTheDocument();
	return locator.element() as HTMLElement;
}
/**
 * Clicks a toast's button by itself: the pointer sometimes missed a toast that was still sliding in.
 * With the pointer it's `equipment.undo.test.ts`'s.
 */
const press = async (button: ReturnType<typeof page.getByRole>) => (await shown(button)).click();
const pressUndo = () => userEvent.keyboard("{Control>}z{/Control}");

beforeEach(() => {
	answer = async () => undone();
	sent.mockReset();
	updated.mockReset();
	provideUndo(((arg: { token: string }) => {
		sent(arg.token);
		const promise = answer();
		return Object.assign(promise, {
			updates: (...updates: unknown[]) => {
				updated(...updates);
				return promise;
			},
		});
	}) as unknown as Parameters<typeof provideUndo>[0]);
	render(Harness);
});

afterEach(async () => {
	// The toaster's and the offers' state is the page's: the next test starts without either.
	answer = async () => undone();
	while (undoNewest());
	if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(1_000);
	vi.useRealTimers();
	await new Promise((resolve) => setTimeout(resolve, 0));
	toast.dismiss();
	await expect.poll(() => document.querySelectorAll("[data-sonner-toast]").length).toBe(0);
});

describe("the toast", () => {
	test("puts the change back with its button, once, with the change's updates", async () => {
		const running = Promise.withResolvers<BulkResult>();
		answer = () => running.promise;
		const change = offer();
		changed("SN-1 updated", change, { updates: () => ["the list"] as never });
		const button = await shown(undoButton());
		button.click();
		button.click();
		await pressUndo();
		expect(sent.mock.calls).toEqual([[change.token]]);
		expect(updated.mock.calls).toEqual([["the list"]]);
		running.resolve(undone());
		await expect.element(page.getByText("Undone")).toBeVisible();
		await expect.element(page.getByText("SN-1 updated")).not.toBeInTheDocument();
		expect(undoNewest()).toBe(false);
	});

	test("links to the deleted record an undo brought back, and goes nowhere by itself", async () => {
		const here = location.href;
		answer = async () =>
			undone({
				link: { type: "order", noun: "Order", label: "ORD-1", target: { id: "7", label: "ORD-1" } },
			});
		changed("ORD-1 deleted", offer());
		await press(undoButton());
		const open = page.getByRole("link", { name: "Open ORD-1" });
		await expect.element(open).toHaveAttribute("href", "/orders/ORD-1");
		await expect.element(page.getByText("Undone")).toBeVisible();
		expect(location.href).toBe(here);

		// Opening it takes the toast away.
		const link = await shown(open);
		link.addEventListener("click", (event) => event.preventDefault());
		link.click();
		await expect.element(open).not.toBeInTheDocument();
	});

	test("links to the one that came back beside why another didn't", async () => {
		answer = async () =>
			undone({
				link: { type: "order", noun: "Order", label: "ORD-1", target: { id: "7", label: "ORD-1" } },
				skipped: [{ label: "ORD-2", reason: "Only 0 filters in stock" }],
			});
		changed("2 deleted", offer({ records: 2 }));
		await press(undoButton());
		await expect.element(page.getByText("1 undone, 1 skipped")).toBeVisible();
		await expect.element(page.getByText("ORD-2: Only 0 filters in stock")).toBeVisible();
		const open = page.getByRole("link", { name: "Open ORD-1" });
		await expect.element(open).toHaveAttribute("href", "/orders/ORD-1");
	});

	test("without a link only says it's undone", async () => {
		changed("SN-1 updated", offer());
		await press(undoButton());
		await expect.element(page.getByText("Undone")).toBeVisible();
		expect(page.getByRole("link").elements()).toHaveLength(0);
	});

	test("without an offer has no Undo", async () => {
		changed("SN-1 updated", undefined);
		await expect.element(page.getByText("SN-1 updated")).toBeVisible();
		expect(undoButton().elements()).toHaveLength(0);
		expect(undoNewest()).toBe(false);
	});

	test("offers Undo for 30 seconds by the clock, also with the pointer on it", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
		changed("SN-1 updated", offer());
		await undoButton().hover();
		await vi.advanceTimersByTimeAsync(29_500);
		await expect.element(undoButton()).toBeVisible();
		await vi.advanceTimersByTimeAsync(1_000);
		await expect.element(undoButton()).not.toBeInTheDocument();
		await pressUndo();
		expect(sent).not.toHaveBeenCalled();
	});

	test("ends once the clock says so, when the computer slept meanwhile", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
		changed("SN-1 updated", offer());
		await expect.element(undoButton()).toBeVisible();
		// Asleep: the clock moves on, the timers don't.
		vi.setSystemTime(Date.now() + 60_000);
		await press(undoButton());
		expect(sent).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1_500);
		await expect.element(undoButton()).not.toBeInTheDocument();
	});

	test("a late answer shortens the offer, by the time since the command was sent", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
		const sentAt = Date.now();
		await vi.advanceTimersByTimeAsync(8_000);
		toastChange("SN-1 updated", offer(), { sentAt });
		await vi.advanceTimersByTimeAsync(21_000);
		await expect.element(undoButton()).toBeVisible();
		await vi.advanceTimersByTimeAsync(1_500);
		await expect.element(undoButton()).not.toBeInTheDocument();
	});

	test("has no Undo when the answer came after its offer ended", async () => {
		toastChange("SN-1 updated", offer({ seconds: 2 }), { sentAt: Date.now() - 8_000 });
		await expect.element(page.getByText("SN-1 updated")).toBeVisible();
		expect(undoButton().elements()).toHaveLength(0);
		await pressUndo();
		expect(sent).not.toHaveBeenCalled();
	});

	test("says what an undo skipped, and why", async () => {
		answer = async () =>
			undone({ done: 1, skipped: [{ label: "SN-2", reason: "Changed by Pieter since" }] });
		changed("2 updated", offer({ records: 2 }));
		await press(undoButton());
		await expect.element(page.getByText("1 undone, 1 skipped")).toBeVisible();
		await expect.element(page.getByText("SN-2: Changed by Pieter since")).toBeVisible();
	});

	test("says that nothing was undone when the answer says so", async () => {
		answer = async () =>
			undone({ done: 0, skipped: [{ label: "SN-1", reason: "Something went wrong" }] });
		changed("SN-1 updated", offer());
		await press(undoButton());
		await expect.element(page.getByText("SN-1: Something went wrong")).toBeVisible();
		expect(page.getByText("Undone").elements()).toHaveLength(0);
	});

	test("a refused undo says why, and is over", async () => {
		answer = async () => error(400, "Changed by Pieter since");
		changed("SN-1 updated", offer());
		await press(undoButton());
		await expect.element(page.getByText("Changed by Pieter since")).toBeVisible();
		await expect.element(undoButton()).not.toBeInTheDocument();
		expect(undoNewest()).toBe(false);
	});

	test("an undo that didn't reach the server can be tried again", async () => {
		answer = () => Promise.reject(new TypeError("Failed to fetch"));
		const change = offer();
		changed("SN-1 updated", change);
		await press(undoButton());
		await expect.element(page.getByText("Couldn't undo the change")).toBeVisible();
		answer = async () => undone();
		await press(undoButton());
		await expect.element(page.getByText("Undone")).toBeVisible();
		expect(sent.mock.calls).toEqual([[change.token], [change.token]]);
	});
});

describe("Ctrl/Cmd+Z", () => {
	test("undoes the newest offer, then the one before it", async () => {
		const [first, second] = [offer(), offer()];
		changed("SN-1 updated", first);
		changed("SN-2 updated", second);
		await pressUndo();
		await pressUndo();
		await pressUndo();
		expect(sent.mock.calls).toEqual([[second.token], [first.token]]);
	});

	test("still works when the toast was closed", async () => {
		const change = offer();
		changed("SN-1 updated", change);
		await press(page.getByRole("button", { name: "Close toast" }));
		await expect.element(page.getByText("SN-1 updated")).not.toBeInTheDocument();
		await pressUndo();
		expect(sent.mock.calls).toEqual([[change.token]]);
	});

	test("does nothing while a text field has the focus", async () => {
		changed("SN-1 updated", offer());
		for (const name of ["Text", "Long text", "Rich text"]) {
			(await shown(page.getByLabelText(name, { exact: true }))).focus();
			await pressUndo();
			expect(sent, name).not.toHaveBeenCalled();
		}
		// A checkbox (a selected row's) isn't typed in.
		(await shown(page.getByLabelText("Tick"))).focus();
		await pressUndo();
		expect(sent).toHaveBeenCalledOnce();
	});

	test("held down undoes one change, and with Shift (redo) none", () => {
		changed("SN-1 updated", offer());
		changed("SN-2 updated", offer());
		const press = (init: KeyboardEventInit) =>
			window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, ...init }));
		press({ shiftKey: true });
		press({ altKey: true });
		press({ repeat: true });
		expect(sent).not.toHaveBeenCalled();
		press({});
		press({ repeat: true });
		expect(sent).toHaveBeenCalledOnce();
	});
});

describe("what can't be undone", () => {
	const told = (label: string) => ({ label, reason: "customer_told" as const });

	test("is counted, the first named with its reason, the others in a list that opens", async () => {
		toastBulkResult(
			undone({
				done: 40,
				undo: offer({ records: 37 }),
				final: [told("ORD-12"), { label: "ORD-13", reason: "more_changed" }, told("ORD-14")],
			}),
			{ sentAt: Date.now() },
		);
		await expect.element(page.getByText("40 updated")).toBeVisible();
		await expect.element(page.getByText("Undo covers 37 of 40")).toBeVisible();
		await expect
			.element(
				page.getByText("ORD-12 can't be undone: the customer reported it and is told of changes"),
			)
			.toBeVisible();
		expect(page.getByText(/ORD-13/).elements()).toHaveLength(0);
		await press(page.getByRole("button", { name: "and 2 more" }));
		await expect
			.element(page.getByText("ORD-13 can't be undone: more changed with it"))
			.toBeVisible();
		await expect.element(page.getByText(/ORD-14 can't be undone/)).toBeVisible();
		// Still the same offer.
		await press(undoButton());
		expect(sent).toHaveBeenCalledOnce();
	});

	test("is counted without a reason too", async () => {
		toastBulkResult(undone({ done: 3, undo: offer({ records: 2 }) }), { sentAt: Date.now() });
		await expect.element(page.getByText("Undo covers 2 of 3")).toBeVisible();
	});

	test("a single change that can't says why, without counting", async () => {
		changed("ORD-12 is now scheduled", undefined, { final: [told("ORD-12")] });
		await expect.element(page.getByText(/ORD-12 can't be undone/)).toBeVisible();
		expect(page.getByText(/Undo covers/).elements()).toHaveLength(0);
		expect(undoButton().elements()).toHaveLength(0);
	});

	test("after Undo a late answer with only final reasons names what stayed changed", async () => {
		const change = offer();
		showOpenOffers([change], Date.now());
		await pressUndo();
		await expect.element(page.getByText("Undone")).toBeVisible();
		toastBulkResult(undone({ done: 2, undo: change, final: [told("ORD-12")] }), {
			sentAt: Date.now(),
		});
		await expect.element(page.getByText(/ORD-12 can't be undone/)).toBeVisible();
		expect(page.getByText("These changes remain").elements()).toHaveLength(1);
		expect(page.getByText("This change can't be undone").elements()).toHaveLength(0);
	});

	test("a late bulk answer keeps the skipped and final reasons after Undo", async () => {
		const change = offer();
		showOpenOffers([change], Date.now());
		await pressUndo();
		await expect.element(page.getByText("Undone")).toBeVisible();
		toastBulkResult(
			undone({
				done: 2,
				undo: change,
				skipped: [{ label: "ORD-11", reason: "ORD-11 is invoiced" }],
				final: [told("ORD-12")],
			}),
			{ sentAt: Date.now() },
		);
		await expect.element(page.getByText("ORD-11 is invoiced")).toBeVisible();
		await expect.element(page.getByText(/ORD-12 can't be undone/)).toBeVisible();
		await expect.element(undoButton()).not.toBeInTheDocument();
		expect(page.getByText(/2 updated/).elements()).toHaveLength(0);
	});

	test("stands beside what was skipped", async () => {
		toastBulkResult(
			undone({
				done: 2,
				skipped: [{ label: "ORD-11", reason: "ORD-11 is invoiced" }],
				undo: offer(),
				final: [told("ORD-12")],
			}),
			{ sentAt: Date.now() },
		);
		await expect.element(page.getByText("2 updated, 1 skipped")).toBeVisible();
		await expect.element(page.getByText("ORD-11 is invoiced")).toBeVisible();
		await expect.element(page.getByText("Undo covers 1 of 2")).toBeVisible();
	});
});

describe("after a reload", () => {
	test("each offer that still runs shows again, for the time it has left", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
		// Newest first, as the server answers.
		const newest = { ...offer({ seconds: 20 }), label: "SN-9" };
		const older = offer({ seconds: 5, records: 3 });
		showOpenOffers([newest, older], Date.now());
		await expect.element(page.getByText("You just changed SN-9")).toBeVisible();
		await expect.element(page.getByText("You just changed 3 records")).toBeInTheDocument();
		await vi.advanceTimersByTimeAsync(6_000);
		await expect.element(page.getByText("You just changed 3 records")).not.toBeInTheDocument();
		await pressUndo();
		expect(sent.mock.calls).toEqual([[newest.token]]);
	});

	test("an offer this page knows already isn't shown twice, nor once it's used", async () => {
		const change = offer();
		changed("SN-1 updated", change);
		showOpenOffers([{ ...change, label: "SN-1" }], Date.now());
		await press(undoButton());
		await expect.element(page.getByText("Undone")).toBeVisible();
		showOpenOffers([{ ...change, label: "SN-1" }], Date.now());
		expect(page.getByText(/You just changed/).elements()).toHaveLength(0);
		expect(sent).toHaveBeenCalledOnce();
	});

	test("a late answer doesn't stretch an offer past its end", async () => {
		const ended = { ...offer({ seconds: 2 }), label: "SN-1" };
		const open = { ...offer({ seconds: 20 }), label: "SN-2" };
		showOpenOffers([open, ended], Date.now() - 8_000);
		await expect.element(page.getByText("You just changed SN-2")).toBeVisible();
		expect(page.getByText("You just changed SN-1").elements()).toHaveLength(0);
	});

	test("an offer shown before its change's own answer came stays one offer", async () => {
		const running = Promise.withResolvers<BulkResult>();
		answer = () => running.promise;
		const change = offer({ records: 2 });
		showOpenOffers([change], Date.now());
		await expect.element(page.getByText("You just changed 2 records")).toBeVisible();
		toastBulkResult(undone({ done: 2, undo: change }), {
			sentAt: Date.now(),
			updates: () => ["the list"] as never,
		});
		await expect.element(page.getByText("2 updated")).toBeVisible();
		await expect.element(page.getByText("You just changed 2 records")).not.toBeInTheDocument();
		await press(undoButton());
		await pressUndo();
		running.resolve(undone({ done: 2 }));
		await expect.element(page.getByText("Undone")).toBeVisible();
		await pressUndo();
		expect(sent.mock.calls).toEqual([[change.token]]);
		expect(updated.mock.calls).toEqual([["the list"]]);
	});

	test("expiry alone leaves a late confirmation visible without Undo", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
		const change = offer({ seconds: 1 });
		const sentAt = Date.now();
		showOpenOffers([change], sentAt);
		await vi.advanceTimersByTimeAsync(2000);
		toastChange("SN-1 updated", change, { sentAt });
		await expect.element(page.getByText("SN-1 updated")).toBeVisible();
		await expect.element(undoButton()).not.toBeInTheDocument();
	});

	test("an offer undone before its change's own answer came isn't offered again", async () => {
		const running = Promise.withResolvers<BulkResult>();
		answer = () => running.promise;
		const change = { ...offer(), label: "SN-1" };
		showOpenOffers([change], Date.now());
		await pressUndo();
		await expect.element(undoButton()).not.toBeInTheDocument();
		// While the undo is under way, and once it's done.
		changed("SN-1 updated", change);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(undoButton().elements()).toHaveLength(0);
		running.resolve(undone());
		await expect.element(page.getByText("Undone")).toBeVisible();
		changed("SN-1 updated", change);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(page.getByText("SN-1 updated").elements()).toHaveLength(0);
		expect(undoButton().elements()).toHaveLength(0);
		await pressUndo();
		expect(sent).toHaveBeenCalledOnce();
	});
});
