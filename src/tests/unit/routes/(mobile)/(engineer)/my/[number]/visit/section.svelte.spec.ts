import { createRawSnippet } from "svelte";
import { expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import VisitSection from "#routes/(mobile)/(engineer)/my/[number]/visit/section.svelte";

test("leaving a visit section keeps its unfinished edit mounted for the return", async () => {
	const { rerender } = await render(VisitSection, {
		current: "notes",
		view: "notes",
		children: createRawSnippet(() => ({ render: () => '<textarea aria-label="Note"></textarea>' })),
	});
	const note = page.getByLabelText("Note");
	await note.fill("Gate code changed");
	const input = note.element();
	await rerender({ current: "complete" });
	expect(input.isConnected).toBe(true);
	expect(input).not.toBeVisible();
	await rerender({ current: "notes" });
	await expect.element(note).toBeVisible();
	await expect.element(note).toHaveValue("Gate code changed");
});

test("completion has its own screen until the record can also appear on the overview", async () => {
	const { rerender } = await render(VisitSection, {
		current: "overview",
		view: "complete",
		children: createRawSnippet(() => ({ render: () => "<p>Sign-off</p>" })),
	});
	const signOff = page.getByText("Sign-off");
	await expect.element(signOff).not.toBeVisible();
	await rerender({ current: "complete" });
	await expect.element(signOff).toBeVisible();
	await rerender({ alsoOnOverview: true });
	await expect.element(signOff).toBeVisible();
	await rerender({ current: "overview" });
	await expect.element(signOff).toBeVisible();
	await rerender({ current: "time" });
	await expect.element(signOff).not.toBeVisible();
	await rerender({ current: null, alsoOnOverview: false });
	await expect.element(signOff).toBeVisible();
});
