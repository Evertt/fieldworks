import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import Arrival from "#routes/(mobile)/(engineer)/my/[number]/arrival.svelte";

const prioritize = vi.hoisted(() => vi.fn());
vi.mock("#routes/(mobile)/(engineer)/my/engineer.remote.ts", () => ({
	prioritizeFindings: prioritize,
}));

const latest = {
	unitId: 18,
	number: "ORD-99",
	completedAt: Temporal.Instant.from("2026-03-19T10:00Z"),
	serial: "D-18",
	text: "Check hinges",
};
const selected = {
	...latest,
	unitId: 17,
	number: "ORD-98",
	serial: "D-17",
	text: "Inspect lower seal",
};
const arrival = {
	contact: { name: "Jo", phone: "0612345678", email: "" },
	place: { name: "Warehouse", detail: "Gate B", url: null },
	planning: null,
	finding: latest,
	others: [],
	canRank: true,
};
const button = page.getByRole("button", { name: /Prioritize earlier findings/ });
const original = page.getByRole("link", { name: /D-18/ });
const replacement = page.getByRole("link", { name: /D-17/ });

test("the ordinary briefing opens immediately and only the linked earlier work changes", async () => {
	const request = Promise.withResolvers<unknown>();
	prioritize.mockReturnValueOnce(request.promise);
	render(Arrival, { arrival, number: "ORD-101" });
	await expect.element(original).toBeVisible();
	expect(prioritize).not.toHaveBeenCalled();
	await button.click();
	await expect.element(original).toBeVisible();
	await expect.element(button).toBeDisabled();
	request.resolve([selected]);
	await expect.element(replacement).toHaveAttribute("href", "/my/ORD-101/earlier/ORD-98");
	await expect.element(original).not.toBeInTheDocument();
	await expect.element(page.getByText("Warehouse · Gate B")).toBeVisible();
	await expect
		.element(page.getByRole("link", { name: /Jo/ }))
		.toHaveAttribute("href", "tel:0612345678");
	await page.getByRole("button", { name: "Show original briefing" }).click();
	await expect.element(original).toBeVisible();
	await expect.element(replacement).not.toBeInTheDocument();
	expect(prioritize).toHaveBeenCalledOnce();
});

test("a late result cannot replace the next order's warning", async () => {
	const request = Promise.withResolvers<unknown>();
	prioritize.mockReturnValueOnce(request.promise);
	const component = await render(Arrival, { arrival, number: "ORD-101" });
	await button.click();
	await component.rerender({
		arrival: { ...arrival, canRank: false, planning: "New warning", finding: null },
		number: "ORD-102",
	});
	request.resolve([selected]);
	await expect.element(page.getByText(/New warning/)).toBeVisible();
	await expect.element(replacement).not.toBeInTheDocument();
	await expect.element(button).not.toBeInTheDocument();
});
