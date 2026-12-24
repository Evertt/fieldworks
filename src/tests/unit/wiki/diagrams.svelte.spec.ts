/** The wiki's clickable diagrams in a browser: explanations, the steps, the modules and the tables. */
import { expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import DataModel from "#wiki/widgets/data-model/data-model.svelte";
import ModuleLinks from "#wiki/widgets/module-links/module-links.svelte";
import OneChange from "#wiki/widgets/one-change/one-change.svelte";
import { steps } from "#wiki/widgets/one-change/one-change.ts";
import SystemMap from "#wiki/widgets/system-map/system-map.svelte";

const explanation = page.getByTestId("explanation");

test("a box opens its explanation, whose words open others, and Back returns", async () => {
	await render(SystemMap);
	await page.getByRole("button", { name: "Pages and calls" }).click();
	await expect.element(explanation).toMatchTextContent(/The gate/);
	await expect
		.element(explanation.getByRole("link", { name: "Remote-function gates" }))
		.toHaveAttribute("href", "/wiki/internals/gates");

	await explanation.getByRole("button", { name: "tenancy" }).click();
	await expect.element(explanation).toMatchTextContent(/Many companies share one app/);
	await explanation.getByRole("button", { name: "Back" }).click();
	await expect.element(explanation).toMatchTextContent(/The gate/);

	await userEvent.keyboard("{Escape}");
	await expect.element(explanation).not.toBeInTheDocument();
});

test("a step says who to whom, also to who can't see the arrows", async () => {
	await render(OneChange);
	expect(document.querySelectorAll('[data-testid="sequence"] li')).toHaveLength(steps.length);
	await expect.element(page.getByText("The page to The gate")).toBeInTheDocument();
});

test("choosing a module says what it needs and lights up its arrows", async () => {
	await render(ModuleLinks);
	const chosen = page.getByTestId("module-links-chosen");
	document.querySelector<HTMLElement>('[data-module-link="trips"]')!.click();
	await expect.element(chosen).toMatchTextContent(/Schedule/);
	await expect
		.poll(() =>
			[...document.querySelectorAll("g[data-active]")].map((edge) => edge.getAttribute("data-to")),
		)
		.toEqual(["schedule"]);
});

test("a table says what it holds, and its references go to the other table's part", async () => {
	await render(DataModel);
	const note = page.getByTestId("table-note");
	await page.getByLabelText("Part of the data model").selectOptions("Orders");
	document.querySelector<HTMLElement>('[data-table="order_note"] button')!.click();
	await expect.element(note).toMatchTextContent(/A note written while working on an order./);

	document.querySelector<HTMLElement>('[data-table="customer"] button')!.click();
	await expect.element(page.getByLabelText("Part of the data model")).toHaveValue("customers");
	await expect.element(note).toMatchTextContent(/A company that owns equipment/);
});
