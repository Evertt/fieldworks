import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import Harness from "./suggested-material.test-harness.svelte";

vi.mock("#lib/orders/components.ts", async () => ({
	canReadLabel: true,
	LabelReader: (await import("#lib/orders/ui/label-reader.svelte")).default,
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => ["Article: R-5X"] }));
vi.mock("#lib/orders/ui/shrink.ts", () => ({ shrinkPhoto: async (file: File) => file }));

const { submit, reload } = vi.hoisted(() => ({ submit: vi.fn(), reload: vi.fn() }));
vi.mock("#modules/materials/portal/field-materials.remote.ts", async () => {
	const { fakeForm, fakeField } = await import("#unit/lib/components/form/fake-form.ts");
	const form = fakeForm(["id", "baseline"], { pending: 0, onsubmit: submit });
	Object.assign(form.fields, {
		lines: Array.from({ length: 4 }, (_, i) => ({
			id: fakeField(`lines[${i}].id`),
			materialId: fakeField(`lines[${i}].materialId`),
			locationId: fakeField(`lines[${i}].locationId`),
			quantity: fakeField(`lines[${i}].quantity`),
			allIssues: () => undefined,
		})),
	});
	return {
		getMyPlaces: async () => [
			{ id: 8, name: "Van", theirs: true, stock: [{ materialId: 4, quantity: 8 }] },
		],
		getUsableMaterials: async () => [
			{ id: 4, name: "Roller", sku: "R-4", unit: "pcs" },
			{ id: 5, name: "Roller", sku: "R-5", supplierCode: "R-5X", unit: "pcs" },
		],
		getSuggestedMaterials: () => ({ current: [] }),
		checkFieldMaterials: reload,
		saveFieldMaterials: form,
	};
});

const saved = { id: 23, materialId: 4, locationId: 8, place: "Van", quantity: 2 };
const button = (name: string) => page.getByRole("button", { name, exact: true });
const add = button("Add 2 pcs more for a total of 4 pcs");
const save = button("Save materials");
const pending = page.getByText("Pending", { exact: true });
beforeEach(() => {
	submit.mockReset();
	reload.mockReset();
});

test("repeating an explanation defaults to keeping the saved amount, then one explicit addition preserves the line and location", async () => {
	render(Harness, { lines: [saved] });
	await expect.element(page.getByText("Current total 2 pcs · Van")).toBeVisible();
	const quantity = page.getByRole("spinbutton", { name: "Quantity" }).element() as HTMLInputElement;
	quantity.form!.requestSubmit();
	expect(submit).not.toHaveBeenCalled();
	await expect.element(page.getByText(/two rollers/)).not.toBeInTheDocument();
	await expect.element(page.getByText("next visit")).not.toBeInTheDocument();
	await button("Leave unchanged").first().click();
	await button("Repeat").click();
	await expect.element(pending).not.toBeInTheDocument();
	expect(submit).not.toHaveBeenCalled();
	const tap = add.first().element() as HTMLButtonElement;
	tap.click();
	tap.click();
	await expect.element(pending).toBeVisible();
	await expect.element(page.getByText(/two rollers/)).not.toBeInTheDocument();
	expect(submit).not.toHaveBeenCalled();
	await save.click();
	expect(Object.fromEntries(submit.mock.calls[0][0])).toEqual({
		id: "12",
		baseline: "[[23,4,2,8]]",
		"lines[0].id": "23",
		"lines[0].materialId": "4",
		"lines[0].quantity": "4",
		"lines[0].locationId": "8",
	});
});

test("a choice is local to the ambiguous line and adding the chosen material uses the ordinary editable form", async () => {
	render(Harness, { lines: [], materialIds: ["4", "5"] });
	const picker = page.getByRole("combobox", { name: "Choose a material" }).first();
	await expect.element(picker).toBeVisible();
	await expect.element(save).not.toBeInTheDocument();
	await expect.element(button("Use 2 pcs from Van")).not.toBeInTheDocument();
	await picker.selectOptions("4");
	await expect.element(save).not.toBeInTheDocument();
	await button("Use 2 pcs from Van").first().click();
	expect(submit).not.toHaveBeenCalled();
	await save.click();
	expect(Object.fromEntries(submit.mock.calls[0][0])).toMatchObject({
		baseline: "[]",
		"lines[0].id": "",
		"lines[0].materialId": "4",
		"lines[0].quantity": "2",
		"lines[0].locationId": "8",
	});
});

test("live changes refresh a clean form, but a second worker's addition blocks replacing a dirty set until reviewed", async () => {
	const component = await render(Harness, { lines: [saved] });
	const three = { ...saved, quantity: 3 };
	await component.rerender({ lines: [three] });
	await button("Set total to 2 pcs").first().click();
	await expect.element(pending).toBeVisible();
	const seal = { ...saved, id: 24, materialId: 5, quantity: 1 };
	await component.rerender({ lines: [three, seal] });
	await expect.element(save).toBeDisabled();
	await button("Discard my changes and load saved lines").click();
	await expect.element(pending).not.toBeInTheDocument();
	expect(reload).toHaveBeenCalledWith("12");
	await expect.element(button("Set total to 2 pcs")).toBeVisible();
	await expect.element(save).not.toBeInTheDocument();
	await button("Leave unchanged").first().click();
	await save.click();
	expect(Object.fromEntries(submit.mock.calls[0][0])).toMatchObject({
		baseline: "[[23,4,3,8],[24,5,1,8]]",
		"lines[0].quantity": "3",
		"lines[1].quantity": "1",
	});
});

test("a lost response refreshes the new line id without replaying the save or losing a later edit", async () => {
	const response = Promise.withResolvers<void>();
	submit.mockImplementationOnce(() => {
		throw new TypeError("Connection lost");
	});
	reload.mockReturnValueOnce(response.promise);
	const component = await render(Harness, { lines: [] });
	await button("Use 2 pcs from Van").click();
	await save.click();
	await expect.poll(() => reload.mock.calls.length).toBe(1);
	await page.getByRole("spinbutton", { name: "Quantity" }).fill("3");
	await component.rerender({ lines: [saved] });
	response.resolve();
	await expect.element(save).toBeEnabled();
	expect(submit).toHaveBeenCalledOnce();
	await expect.element(pending).toBeVisible();
	await save.click();
	expect(Object.fromEntries(submit.mock.calls[1][0])).toMatchObject({
		baseline: "[[23,4,2,8]]",
		"lines[0].id": "23",
		"lines[0].quantity": "3",
	});
});

test("a recognized label reopens the picker and only a manual choice edits the draft", async () => {
	const component = await render(Harness, { lines: [saved] });
	await expect.element(page.getByRole("combobox", { name: /Material: Roller/ })).toBeVisible();
	const input = component.container.querySelector<HTMLInputElement>("input[type=file]")!;
	const files = new DataTransfer();
	files.items.add(new File(["temporary"], "plate.jpg", { type: "image/jpeg" }));
	input.files = files.files;
	input.dispatchEvent(new Event("change", { bubbles: true }));
	await page.getByRole("button", { name: /Find Roller .*R-5X/ }).click();
	await expect.element(pending).not.toBeInTheDocument();
	await page.getByRole("option", { name: /R-5/ }).click();
	await expect.element(pending).toBeVisible();
	expect(submit).not.toHaveBeenCalled();
});
