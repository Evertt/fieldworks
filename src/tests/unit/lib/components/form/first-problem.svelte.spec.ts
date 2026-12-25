import { expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import Harness from "./first-problem.test-harness.svelte";

const save = () => page.getByRole("button", { name: "Save" });
const contact = () => page.getByLabelText("Contact");

test("a refused form scrolls to its first problem and focuses it, once it's answered", async () => {
	const answer = Promise.withResolvers<void>();
	render(Harness, { refused: ["Address", "Contact"], answered: answer.promise });

	await save().click();
	await expect.element(page.getByRole("button", { name: "Loading Save" })).toBeDisabled();
	expect(contact().element()).not.toBe(document.activeElement);
	answer.resolve();
	// The first on the page, not the first refused.
	await expect.element(contact()).toHaveFocus();
	await expect.element(contact()).toBeInViewport();
});

test("an accepted form stays where it is", async () => {
	render(Harness, { refused: [], answered: Promise.resolve() });

	await save().click();
	await expect.element(save()).toBeEnabled();
	await new Promise(requestAnimationFrame);
	await expect.element(save()).toBeInViewport();
	expect(document.activeElement?.closest("[data-slot=field]") ?? null).toBeNull();
});

test.each([
	["its control of choice, not a hidden input of a list screens long", "Units", "Add units"],
	["a pad to draw on", "Signature", "Signature"],
	["what's wrong, without a control to correct it with", "Site", "Site is wrong"],
	["what's wrong with the form as a whole", "Version", "Version is wrong"],
])("beyond a field with one control it's %s", async (_, refused, focused) => {
	render(Harness, { refused: [refused], answered: Promise.resolve() });

	await save().click();
	const place = () => document.activeElement as HTMLElement;
	await expect.poll(() => place().ariaLabel ?? place().textContent?.trim()).toBe(focused);
	await expect.element(place()).toBeInViewport();
});
