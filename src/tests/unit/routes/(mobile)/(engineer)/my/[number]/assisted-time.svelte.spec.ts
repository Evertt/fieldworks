import * as v from "valibot";
import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { assistedTimeSchema } from "#lib/orders/time/time.ts";
import { fakeForm, fakeField } from "#unit/lib/components/form/fake-form.ts";

import Harness from "./assisted-time.test-harness.svelte";

const { preflight, check } = vi.hoisted(() => ({ preflight: vi.fn(), check: vi.fn() }));
vi.mock("#routes/(mobile)/(engineer)/my/engineer.remote.ts", () => ({
	saveAssistedTime: { for: () => ({ preflight }) },
	checkAssistedTime: check,
}));

// Kit requires form-specific names even when the fields only exist in FormData.
const receiptFields = (stale = false) => ({
	timeReview: fakeField("timeReview/assisted", stale ? ["Changed"] : []),
	clientKey: fakeField("clientKey/assisted"),
});

test("a lost response keeps the visit open until a receipt confirms the save", async () => {
	const saved = vi.fn();
	const sent: FormData[] = [];
	const form = fakeForm(["distanceTo"], {
		onsubmit(data) {
			sent.push(data);
			throw new TypeError("Connection lost");
		},
	});
	Object.assign(form.fields, receiptFields());
	Object.defineProperty(form, "element", { get: () => document.querySelector("form") });
	preflight.mockReturnValue(form);
	check
		.mockRejectedValueOnce(new TypeError("Still offline"))
		.mockResolvedValueOnce(false)
		.mockResolvedValueOnce(false)
		.mockResolvedValueOnce(true);
	const discard = vi.fn();
	let review = "a".repeat(64);
	render(Harness, { saved, discard, review: () => review });
	const save = page.getByRole("button", { name: "Save time" });
	const unresolved = page.getByText("Unresolved");
	await expect.element(unresolved).not.toBeInTheDocument();
	await save.click();
	await expect.element(unresolved).toBeVisible();
	expect(saved).not.toHaveBeenCalled();
	expect(preflight).toHaveBeenCalledWith(assistedTimeSchema);
	const payload = Object.fromEntries(sent[0]);
	expect(payload).not.toHaveProperty("timeReview");
	expect(payload).not.toHaveProperty("clientKey");
	const parsed = v.parse(assistedTimeSchema, {
		...payload,
		clientKey: payload["clientKey/assisted"],
		timeReview: payload["timeReview/assisted"],
		travelToMinutes: Number(payload.travelToMinutes),
		travelBackMinutes: Number(payload.travelBackMinutes),
		distanceTo: Number(payload.distanceTo),
		distanceBack: Number(payload.distanceBack),
	});
	expect(parsed.distanceTo).toBe(14);
	expect(check).toHaveBeenCalledWith({
		orderId: 1,
		clientKey: sent[0].get("clientKey/assisted"),
		timeReview: "a".repeat(64),
	});
	await page.getByRole("button", { name: "Discard" }).click();
	expect(discard).not.toHaveBeenCalled();
	await save.click();
	expect(sent).toHaveLength(1);
	await page.getByRole("button", { name: "Check" }).click();
	review = "b".repeat(64);
	await save.click();
	expect(sent[1].get("timeReview/assisted")).toBe("a".repeat(64));
	expect(sent[1].get("clientKey/assisted")).toBe(sent[0].get("clientKey/assisted"));
	await page.getByRole("textbox", { name: "Distance" }).fill("15");
	await save.click();
	expect(sent[2].get("clientKey/assisted")).not.toBe(sent[1].get("clientKey/assisted"));
	await expect.element(unresolved).not.toBeInTheDocument();
	expect(saved).toHaveBeenCalledOnce();
});

test.each([true, false])("refreshes and discards only a stale visit (stale: %s)", async (stale) => {
	const saved = vi.fn();
	const discard = vi.fn();
	const form = fakeForm(["timeReview"], { issues: ["Refused"] });
	Object.assign(form.fields, receiptFields(stale));
	Object.defineProperty(form, "element", { get: () => document.querySelector("form") });
	preflight.mockReturnValue(form);
	check.mockReset().mockResolvedValue(false);
	render(Harness, { saved, discard, review: () => "a".repeat(64) });
	await page.getByRole("button", { name: "Save time" }).click();
	expect(saved).not.toHaveBeenCalled();
	expect(check).toHaveBeenCalledTimes(stale ? 1 : 0);
	expect(discard).toHaveBeenCalledTimes(stale ? 1 : 0);
});
