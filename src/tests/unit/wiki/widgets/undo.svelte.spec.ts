import { afterEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import UndoPlayground from "#wiki/widgets/undo/undo-playground.svelte";
import UndoTimeline from "#wiki/widgets/undo/undo-timeline.svelte";

const status = () => document.querySelector("[data-playground-status]")?.textContent?.trim() ?? "";
const toasts = () => document.querySelectorAll("[data-playground-toasts] li").length;
const undoButton = () => page.getByRole("button", { name: "Undo" });

afterEach(() => vi.restoreAllMocks());

/** Gives the playground's order `label` as you, from its select. */
async function give(label: string) {
	await page.getByLabelText("Give it a status").selectOptions(label);
	await page.getByRole("button", { name: "Apply" }).click();
}

test("a status you give offers Undo, which puts it back and marks the change in the history", async () => {
	await render(UndoPlayground);
	await give("Scheduled");
	await expect.poll(status).toBe("Scheduled");
	await expect.element(page.getByText("ORD-2026-00042 is now scheduled")).toBeVisible();

	await undoButton().click();
	await expect.poll(status).toBe("Quote");
	await expect.element(page.getByText("Undone", { exact: true }).first()).toBeVisible();
	const history = document.querySelector("[data-playground-history]")!;
	expect(history.textContent).toContain("You undid a change to ORD-2026-00042");
});

test("a colleague's change in between refuses the undo, naming them", async () => {
	await render(UndoPlayground);
	await give("Scheduled");
	await page.getByRole("button", { name: "Anouk de Vries changes it" }).click();
	await undoButton().click();
	await expect.element(page.getByText("Changed by Anouk de Vries since")).toBeVisible();
	expect(status()).not.toBe("Quote");
});

test("an order the customer reported gets no Undo, and the toast says why", async () => {
	await render(UndoPlayground);
	await page.getByRole("switch", { name: "The customer reported this order" }).click();
	await give("Scheduled");
	await expect.element(page.getByText(/the customer reported it and is told/)).toBeVisible();
	expect(undoButton().elements()).toHaveLength(0);
	await userEvent.keyboard("{Control>}z{/Control}");
	expect(status()).toBe("Scheduled");
});

test("Ctrl+Z undoes a change whose toast was closed", async () => {
	await render(UndoPlayground);
	await give("Completed");
	await page.getByRole("button", { name: "Close" }).click();
	await expect.poll(toasts).toBe(0);
	await userEvent.keyboard("{Control>}z{/Control}");
	await expect.poll(status).toBe("Quote");
});

test("the offer goes when its time is up, for Ctrl+Z too", async () => {
	await render(UndoPlayground, { seconds: 1 });
	await give("Cancelled");
	await expect.poll(toasts).toBe(1);
	await expect.poll(toasts, { timeout: 3000 }).toBe(0);
	await userEvent.keyboard("{Control>}z{/Control}");
	expect(status()).toBe("Cancelled");
});

test("an offer whose time is up undoes nothing, though its timer hasn't run yet", async () => {
	await render(UndoPlayground);
	await give("Completed");
	await expect.poll(status).toBe("Completed");
	// As after a sleep: the clock went on, the timer stood still.
	const later = Date.now() + 31_000;
	vi.spyOn(Date, "now").mockImplementation(() => later);
	await userEvent.keyboard("{Control>}z{/Control}");
	expect(status()).toBe("Completed");
	await undoButton().click();
	await expect.poll(toasts).toBe(0);
	expect(status()).toBe("Completed");
});

test("a status you chose goes when your colleague gives it first, so it's never given twice", async () => {
	await render(UndoPlayground);
	const select = page.getByLabelText("Give it a status");
	await select.selectOptions("Cancelled");
	await page.getByRole("button", { name: "Anouk de Vries changes it" }).click();
	await expect.poll(status).toBe("Cancelled");
	await expect.element(select).toHaveValue("");
	await expect.element(page.getByRole("button", { name: "Apply" })).toBeDisabled();
	expect(document.querySelectorAll("[data-playground-history] li")).toHaveLength(1);
});

test("starting over clears the status you chose", async () => {
	await render(UndoPlayground);
	const select = page.getByLabelText("Give it a status");
	await select.selectOptions("Completed");
	await page.getByRole("button", { name: "Start over" }).click();
	await expect.element(select).toHaveValue("");
	await expect.element(page.getByRole("button", { name: "Apply" })).toBeDisabled();
});

test("the timeline says what an undo does at the moment it arrives", async () => {
	await render(UndoTimeline);
	const outcome = () => document.querySelector("[data-outcome]")?.getAttribute("data-outcome");
	expect(outcome()).toBe("undone");
	await page.getByRole("slider").fill("45");
	await expect.poll(outcome).toBe("stays");
	await page.getByRole("button", { name: "A delete" }).click();
	await expect.element(page.getByText(/the record stays deleted/)).toBeVisible();
});
