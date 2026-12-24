import { expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import Harness from "./line-items.test-harness.svelte";

test("removing the middle row after changing the last submits the last row's values at its new place", async () => {
	render(Harness);
	const line = (n: number) => page.getByRole("group", { name: `Line ${n}` });
	await line(3).getByRole("textbox", { name: "Name" }).fill("changed");
	await line(3).getByRole("spinbutton", { name: "Quantity" }).fill("0.29");
	await line(3).getByRole("combobox", { name: "Unit" }).selectOptions("m");
	await line(3).getByRole("checkbox", { name: "Optional" }).click();

	await line(2).getByRole("button", { name: "Remove" }).click();

	await expect.element(line(2).getByRole("textbox", { name: "Name" })).toHaveValue("changed");
	await page.getByRole("button", { name: "Save" }).click();
	const output = page.getByRole("status");
	await expect.element(output).not.toBeEmptyDOMElement();
	const entries = (JSON.parse(output.element().textContent!) as string[]).map((entry) =>
		entry.split(","),
	);
	expect(Object.fromEntries(entries)).toEqual({
		"lines[0].name": "a",
		"lines[0].quantity": "1",
		"lines[0].unit": "pcs",
		"lines[1].name": "changed",
		"lines[1].quantity": "0.29",
		"lines[1].unit": "m",
		"lines[1].optional": "on",
	});
});

test("an emptied number stays empty, and restarting brings the first rows back", async () => {
	render(Harness);
	const quantity = page
		.getByRole("group", { name: "Line 1" })
		.getByRole("spinbutton", { name: "Quantity" });
	await userEvent.clear(quantity);
	await expect.element(quantity).toHaveValue(null);
	await page.getByRole("button", { name: "Restart" }).click();
	await expect.element(quantity).toHaveValue(1);
});
