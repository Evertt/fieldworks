import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import LabelReader from "#lib/orders/ui/label-reader.svelte";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("#lib/orders/ui/shrink.ts", () => ({ shrinkPhoto: async (file: File) => file }));

const entries = [
	{ id: 17, name: "Door 17", serial: "D-00017", model: "RD-3" },
	{ id: 18, name: "Door 18", serial: "D-00O17", model: "RD-3" },
];
const photo = new File(["synthetic bytes"], "ignored.jpg", { type: "image/jpeg" });
const read = page.getByRole("button", { name: "Read nameplate" });
beforeEach(() => {
	invoke.mockReset();
});

test("an explicit local command reads only the selected image, and a possible match waits for confirmation", async () => {
	const onchoose = vi.fn();
	invoke.mockResolvedValue(["Serial number D-00017", "Model RD-3"]);
	render(LabelReader, { entries, photo, onchoose });
	expect(invoke).not.toHaveBeenCalled();
	await read.click();
	await expect.element(page.getByText("D-00017")).toBeVisible();
	expect(invoke).toHaveBeenCalledExactlyOnceWith("read_label", await photo.arrayBuffer());
	await expect.element(page.getByText("RD-3")).toBeVisible();
	await expect
		.element(page.getByRole("button", { name: "Use Door 18 for this photo" }))
		.toBeVisible();
	expect(onchoose).not.toHaveBeenCalled();
	await page.getByRole("button", { name: "Use Door 17 for this photo" }).click();
	expect(onchoose).toHaveBeenCalledExactlyOnceWith(17);
	await expect.element(page.getByText("D-00017")).not.toBeInTheDocument();
});

test("an unreadable image supports retry, and cancel ignores a late result", async () => {
	const onchoose = vi.fn();
	const wait = Promise.withResolvers<string[]>();
	invoke.mockResolvedValueOnce([]).mockReturnValueOnce(wait.promise);
	render(LabelReader, { entries, photo, onchoose });
	await read.click();
	await expect.element(page.getByText(/No readable code/)).toBeVisible();
	await read.click();
	await expect.element(page.getByText("Reading on this device…")).toBeVisible();
	await page.getByRole("button", { name: "Cancel" }).click();
	wait.resolve(["S/N: D-00017"]);
	await expect.element(read).toBeEnabled();
	await expect.element(page.getByText("D-00017")).not.toBeInTheDocument();
	expect(onchoose).not.toHaveBeenCalled();
});

test("temporary material lookups never join the enclosing form", async () => {
	const onchoose = vi.fn();
	invoke.mockResolvedValue(["Article: MAT-0123"]);
	const component = await render(LabelReader, {
		entries: [{ id: 7, article: "MAT-0123", name: "Roller" }],
		onchoose,
	});
	const input = component.container.querySelector("input")!;
	expect(input.name).toBe("");
	const selection = new DataTransfer();
	selection.items.add(photo);
	input.files = selection.files;
	input.dispatchEvent(new Event("change", { bubbles: true }));
	await expect.element(page.getByRole("button", { name: "Find Roller in the list" })).toBeVisible();
	expect(input.files?.length).toBe(0);
	await page.getByRole("button", { name: "Cancel" }).click();
	await expect.element(page.getByText("MAT-0123")).not.toBeInTheDocument();
	expect(onchoose).not.toHaveBeenCalled();
});

test("an unavailable native service leaves the picker available and discloses no error payload", async () => {
	const onchoose = vi.fn();
	invoke.mockRejectedValue(new Error("Internal native detail"));
	render(LabelReader, { entries, photo, onchoose });
	await read.click();
	await expect.element(page.getByText(/This device could not read/)).toBeVisible();
	await expect.element(page.getByText(/Internal native detail/)).not.toBeInTheDocument();
	expect(onchoose).not.toHaveBeenCalled();
});

test("even an exact match cannot move a photo already assigned to a unit or inspection point", async () => {
	const onchoose = vi.fn();
	invoke.mockResolvedValue(["S/N: D-00017"]);
	render(LabelReader, { entries, photo, assigned: true, onchoose });
	await read.click();
	await expect.element(page.getByText("Door 17")).toBeVisible();
	await expect.element(page.getByRole("button", { name: /Use Door/ })).not.toBeInTheDocument();
	expect(onchoose).not.toHaveBeenCalled();
});
