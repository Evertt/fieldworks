import { expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import UndoPlayground from "#wiki/widgets/undo/undo-playground.svelte";
import UndoTimeline from "#wiki/widgets/undo/undo-timeline.svelte";

const status = () => document.querySelector("[data-playground-status]")?.textContent?.trim() ?? "";
const toasts = () => document.querySelectorAll("[data-playground-toasts] li").length;
const undoButton = () => page.getByRole("button", { name: "Undo" });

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

test("the timeline says what an undo does at the moment it arrives", async () => {
	await render(UndoTimeline);
	const outcome = () => document.querySelector("[data-outcome]")?.getAttribute("data-outcome");
	expect(outcome()).toBe("undone");
	await page.getByRole("slider").fill("45");
	await expect.poll(outcome).toBe("stays");
	await page.getByRole("button", { name: "A delete" }).click();
	await expect.element(page.getByText(/the record stays deleted/)).toBeVisible();
});
