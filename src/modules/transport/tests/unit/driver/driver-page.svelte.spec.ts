/**
 * Signing the proof of delivery in the driver's app: only a drawn stroke counts as the receiver's
 * signature (not a tap, nor a gesture the phone took over), clearing takes it away, and what's sent
 * is a drawing the server accepts, for the stop it was drawn for.
 */
import * as v from "valibot";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { signature } from "#lib/signature.ts";
import DriverPage from "#modules/transport/driver/driver-page.svelte";

const remote = vi.hoisted(() => ({
	trips: [] as unknown[],
	sign: vi.fn(async (_input: { stopId: number; name: string; signature: string }) => {}),
}));

vi.mock("#lib/components/activity/live-activity.svelte.ts", () => ({ refreshOnActivity() {} }));
vi.mock("#modules/transport/driver/driver.remote.ts", () => ({
	getMyTrips: () => Object.assign(Promise.resolve(remote.trips), { refresh: async () => {} }),
	arriveAtStop: async () => {},
	signProofOfDelivery: remote.sign,
}));

/** A trip on its way with one unload stop to sign for. */
const trip = (id: number) => {
	const at = Temporal.Instant.from("2026-12-10T10:20:00Z");
	return {
		id,
		number: `R-${id}`,
		status: "on_the_way",
		customer: "Hendrix Foods",
		pallets: 12,
		startsAt: at,
		vehicle: "V-42-BTB",
		stops: [
			{
				id: id * 10,
				tripId: id,
				kind: "unload",
				name: `Dock ${id}`,
				address: null,
				plannedAt: at,
				pallets: 12,
				arrivedAt: at,
				podName: null,
				podAt: null,
			},
		],
	};
};

const pad = () => page.getByLabelText("Signature", { exact: true });
const confirm = () => page.getByRole("button", { name: "Confirm delivery" });
const receiver = () => page.getByLabelText("Receiver's name");
const start = () => page.getByRole("button", { name: "Start CMR / POD" });
const drawing = () => (pad().element() as HTMLCanvasElement).toDataURL("image/png");

/** Sends the pad pointer events at these points, from its top left corner. */
function pointer(...events: [type: string, x: number, y: number][]) {
	const canvas = pad().element();
	const box = canvas.getBoundingClientRect();
	for (const [type, x, y] of events) {
		canvas.dispatchEvent(
			new PointerEvent(type, {
				pointerId: 1,
				isPrimary: true,
				button: 0,
				bubbles: true,
				cancelable: true,
				clientX: box.left + x,
				clientY: box.top + y,
			}),
		);
	}
}

const stroke = () =>
	pointer(
		["pointerdown", 20, 40],
		["pointermove", 60, 70],
		["pointermove", 100, 30],
		["pointerup", 100, 30],
	);

/** A stroke the phone takes over: the browser cancels the pointer, which then leaves. */
const cancelledStroke = () =>
	pointer(
		["pointerdown", 30, 90],
		["pointermove", 90, 60],
		["pointercancel", 90, 60],
		["pointerleave", 90, 60],
	);

beforeEach(() => {
	remote.trips = [trip(1)];
	remote.sign.mockClear();
});

/** Opens the proof of delivery of the first trip, with the receiver's name filled in. */
async function openPod() {
	await render(DriverPage);
	await start().first().click();
	await receiver().fill("Robin Receiver");
	await expect.element(confirm()).toBeDisabled();
}

test("a tap, also a wobbly one, is no signature", async () => {
	await openPod();
	pointer(["pointerdown", 20, 40], ["pointerup", 20, 40], ["pointerleave", 20, 40]);
	pointer(["pointerdown", 20, 40], ["pointermove", 21, 41], ["pointerup", 21, 41]);
	await expect.element(confirm()).toBeDisabled();
});

test("a drawn signature is sent with the receiver's name, as a drawing the server accepts", async () => {
	await openPod();
	stroke();
	await confirm().click();
	await expect.poll(() => remote.sign.mock.calls.length).toBe(1);
	const [sent] = remote.sign.mock.calls[0];
	expect(sent).toMatchObject({ stopId: 10, name: "Robin Receiver" });
	expect(v.is(signature(), sent.signature)).toBe(true);
	await expect.element(start()).toBeVisible();
});

test("a stroke the phone cancels is no signature", async () => {
	await openPod();
	cancelledStroke();
	await expect.element(confirm()).toBeDisabled();
});

test("a cancelled stroke leaves the finished ones as they were", async () => {
	await openPod();
	stroke();
	const finished = drawing();
	cancelledStroke();
	expect(drawing()).toBe(finished);
	await confirm().click();
	await expect.poll(() => remote.sign.mock.calls.length).toBe(1);
	expect(remote.sign.mock.calls[0][0].signature).toBe(finished);
});

test("clearing takes the signature away, until it's drawn again", async () => {
	await openPod();
	const empty = drawing();
	stroke();
	await expect.element(confirm()).toBeEnabled();
	await page.getByRole("button", { name: "Clear" }).click();
	await expect.element(confirm()).toBeDisabled();
	expect(drawing()).toBe(empty);
	stroke();
	await expect.element(confirm()).toBeEnabled();
});

test("a signature drawn for one delivery isn't sent for another", async () => {
	remote.trips = [trip(1), trip(2)];
	await openPod();
	stroke();
	await expect.element(confirm()).toBeEnabled();
	// The other trip's is the only one left to start.
	await start().click();
	await expect.element(receiver()).toHaveValue("");
	await receiver().fill("Sam Second");
	await expect.element(confirm()).toBeDisabled();
});

test("a late receipt leaves the next recipient's name and signature in place", async () => {
	remote.trips = [trip(1), trip(2)];
	const receipt = Promise.withResolvers<void>();
	remote.sign.mockReturnValueOnce(receipt.promise);
	await openPod();
	stroke();
	await confirm().click();
	await expect.poll(() => remote.sign.mock.calls.length).toBe(1);

	await start().click();
	await receiver().fill("Sam Second");
	stroke();
	const signed = drawing();
	receipt.resolve();
	await receipt.promise;
	await expect.element(confirm()).toBeEnabled();
	await expect.element(receiver()).toHaveValue("Sam Second");
	expect(drawing()).toBe(signed);
});
