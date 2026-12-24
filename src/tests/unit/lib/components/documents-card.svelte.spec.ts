import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { resetHistoryDialogs } from "#unit/lib/components/fake-history-dialog.svelte.ts";

import Harness from "./documents-card.test-harness.svelte";
import { fakeForm, fakeIdForm } from "./form/fake-form.ts";

vi.mock(
	"#lib/components/history-dialog.svelte.ts",
	() => import("#unit/lib/components/fake-history-dialog.svelte.ts"),
);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("svelte-sonner", () => ({ toast }));

beforeEach(() => resetHistoryDialogs());

const document = (id: number, title: string, place: string) => ({
	id,
	version: 3,
	title,
	place,
	contentType: "application/pdf",
	size: 1000,
	filename: `${title}.pdf`,
	createdAt: Temporal.Instant.from("2026-10-14T13:30:00Z"),
});
const documents = [document(1, "Manual", "Hall"), document(2, "Plan", "Roof")];

/** The office's forms, and what each was sent. */
function office() {
	const sent = { add: vi.fn(), edit: vi.fn(), remove: vi.fn() };
	const fields = ["id", "version", "ownerId", "title", "place", "file"];
	const add = fakeForm(fields, { onsubmit: sent.add });
	const keys: string[] = [];
	const edit = fakeForm(fields, { onsubmit: sent.edit });
	return {
		sent,
		/** The keys of the edit form's instances asked for. */
		keys,
		office: {
			description: "Everyone reads these.",
			add: { for: () => add },
			parent: { ownerId: "7" },
			edit: { for: (key: string) => (keys.push(key), edit) },
			remove: fakeIdForm({ onsubmit: sent.remove }),
		} as never,
	};
}

const data = (form: ReturnType<typeof vi.fn>) =>
	Object.fromEntries((form.mock.calls[0][0] as FormData).entries());

test("a portal's shows the list only, and nothing without documents", async () => {
	const { rerender } = await render(Harness, { documents });
	await expect.element(page.getByRole("link", { name: "Open Manual" })).toBeVisible();
	expect(page.getByRole("button").elements()).toHaveLength(0);
	expect(page.getByText("At Hall").elements()).toHaveLength(0);

	await rerender({ documents: [] });
	expect(page.getByText("Documents").elements()).toHaveLength(0);
});

test("uploading sends whose it is and the kind's own field, which starts afresh", async () => {
	const { sent, office: given } = office();
	await render(Harness, { documents: [], office: given });

	await page.getByRole("textbox", { name: "Title" }).fill("Drawing");
	await page.getByRole("textbox", { name: "Place" }).fill("Cellar");
	await page.getByRole("button", { name: "Upload" }).click();

	expect(data(sent.add)).toMatchObject({ ownerId: "7", title: "Drawing", place: "Cellar" });
	await expect.poll(() => toast.success.mock.calls).toEqual([["Document added"]]);
	await expect.element(page.getByRole("textbox", { name: "Place" })).toHaveValue("");
});

test("edits, then deletes, each the document chosen, one dialog at a time", async () => {
	const { sent, office: given } = office();
	await render(Harness, { documents, office: given });
	await expect.element(page.getByText("At Roof")).toBeVisible();

	await page.getByRole("button", { name: "Edit Plan" }).click();
	await page.getByRole("menuitem", { name: "Edit" }).click();
	const dialog = page.getByRole("dialog");
	await expect.element(dialog.getByRole("textbox", { name: "Title" })).toHaveValue("Plan");
	await expect.element(dialog.getByRole("textbox", { name: "Place" })).toHaveValue("Roof");
	expect(page.getByRole("alertdialog").elements()).toHaveLength(0);
	await dialog.getByRole("button", { name: "Save" }).click();
	expect(data(sent.edit)).toEqual({ id: "2", version: "3", title: "Plan", place: "Roof" });
	await expect.element(dialog).not.toBeInTheDocument();

	await page.getByRole("button", { name: "Edit Manual" }).click();
	await page.getByRole("menuitem", { name: "Delete" }).click();
	const question = page.getByRole("alertdialog");
	await expect.element(question.getByText("Delete Manual?")).toBeVisible();
	expect(page.getByRole("dialog").elements()).toHaveLength(0);
	await question.getByRole("button", { name: "Delete" }).click();
	expect(data(sent.remove)).toEqual({ id: "1" });
	await expect.element(question).not.toBeInTheDocument();
});

test("each edit has a form of its own, so a cancelled one doesn't come back", async () => {
	const { keys, office: given } = office();
	await render(Harness, { documents, office: given });
	const edit = async () => {
		await page.getByRole("button", { name: "Edit Plan" }).click();
		await page.getByRole("menuitem", { name: "Edit" }).click();
		await expect.element(page.getByRole("dialog")).toBeVisible();
		return keys.at(-1);
	};

	const first = await edit();
	await page.getByRole("button", { name: "Cancel" }).click();
	await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
	// Closing keeps the form: what it shows stays while the dialog goes.
	expect(keys.at(-1)).toBe(first);
	expect(await edit()).not.toBe(first);
});
