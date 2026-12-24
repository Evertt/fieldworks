import { expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import Harness from "./first-problem.test-harness.svelte";

const save = () => page.getByRole("button", { name: "Save" });

test("a refused form scrolls to its first problem and focuses it, once it's answered", async () => {
	const answer = Promise.withResolvers<void>();
	render(Harness, { refused: ["Address", "Contact"], answered: answer.promise });

	await save().click();
	await expect.element(save()).toHaveFocus();
	answer.resolve();
	// The first on the page, not the first refused.
	const contact = page.getByLabelText("Contact");
	await expect.element(contact).toHaveFocus();
	await expect.element(contact).toBeInViewport();
});

test("an accepted form stays where it is", async () => {
	render(Harness, { refused: [], answered: Promise.resolve() });

	await save().click();
	await new Promise(requestAnimationFrame);
	await expect.element(save()).toHaveFocus();
});
