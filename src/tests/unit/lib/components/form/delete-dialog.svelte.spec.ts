import type { RemoteForm } from "$app/server";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import type { UndoableDeletion } from "#lib/activity/undo.ts";
import DeleteDialog from "#lib/components/form/delete-dialog.svelte";
import { toastChange } from "#lib/components/undo/undo-toast.ts";
import { leaves, resetHistoryDialogs } from "#unit/lib/components/fake-history-dialog.svelte.ts";

import { fakeIdForm } from "./fake-form.ts";

// The dialog opens with a history entry of its own, through SvelteKit's router, which a component
// test hasn't got.
vi.mock(
	"#lib/components/history-dialog.svelte.ts",
	() => import("#unit/lib/components/fake-history-dialog.svelte.ts"),
);

vi.mock("#lib/components/undo/undo-toast.ts", () => ({ toastChange: vi.fn() }));

beforeEach(() => {
	resetHistoryDialogs();
	vi.mocked(toastChange).mockReset();
});

const props = {
	id: "42",
	title: "Delete this customer?",
	description: "Their orders and equipment stay.",
};

test("asks for confirmation before deleting", async () => {
	render(DeleteDialog, { form: fakeIdForm(), ...props });

	expect(page.getByRole("alertdialog").elements()).toHaveLength(0);
	await page.getByRole("button", { name: "Delete" }).click();

	const dialog = page.getByRole("alertdialog");
	await expect.element(dialog.getByText("Delete this customer?")).toBeVisible();
	await expect.element(dialog.getByText("Their orders and equipment stay.")).toBeVisible();
});

test("confirming submits the record's id", async () => {
	const onsubmit = vi.fn();
	render(DeleteDialog, { form: fakeIdForm({ onsubmit }), ...props });

	await page.getByRole("button", { name: "Delete" }).click();
	await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

	expect(onsubmit).toHaveBeenCalledOnce();
	expect(Object.fromEntries(onsubmit.mock.calls[0][0])).toEqual({ id: "42" });
});

test("deleting leaves the page's queries alone, as the form refreshes what it changes", async () => {
	const onupdates = vi.fn();
	const onsubmit = vi.fn();
	render(DeleteDialog, { form: fakeIdForm({ onsubmit, onupdates }), ...props });

	await page.getByRole("button", { name: "Delete" }).click();
	await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

	expect(onsubmit).toHaveBeenCalledOnce();
	// `updates()` with nothing: none of the page's queries, instead of all of them.
	expect(onupdates.mock.calls).toEqual([[]]);
});

test("cancelling closes the dialog without submitting", async () => {
	const onsubmit = vi.fn();
	render(DeleteDialog, { form: fakeIdForm({ onsubmit }), ...props });

	await page.getByRole("button", { name: "Delete" }).click();
	await page.getByRole("button", { name: "Cancel" }).click();

	await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
	expect(onsubmit).not.toHaveBeenCalled();
});

test("shows why the server refused", async () => {
	render(DeleteDialog, {
		form: fakeIdForm({ issues: ["This customer still has open orders."] }),
		...props,
	});

	await page.getByRole("button", { name: "Delete" }).click();

	await expect
		.element(page.getByRole("alertdialog").getByRole("alert"))
		.toHaveTextContent("This customer still has open orders.");
});

test("the confirm button is disabled while deleting", async () => {
	render(DeleteDialog, { form: fakeIdForm({ pending: 1 }), ...props, label: "Remove" });

	await page.getByRole("button", { name: "Remove" }).click();

	const confirm = page.getByRole("alertdialog").getByRole("button", { name: "Loading Remove" });
	await expect.element(confirm).toBeDisabled();
	await expect.element(confirm.getByRole("status")).toBeInTheDocument();
});

describe("a deletion that can be undone", () => {
	const undo = { token: "t", records: 1, expiresAt: "2026-10-01T10:00:30Z" };
	const undoable = { done: "ORD-1 deleted", updates: () => [] };
	const undoableForm = (options: Parameters<typeof fakeIdForm>[0] = {}) =>
		fakeIdForm({ result: { location: "/orders", undo }, ...options }) as RemoteForm<
			{ id: string },
			UndoableDeletion
		>;

	test("goes where the form says, with a toast that offers Undo", async () => {
		render(DeleteDialog, { form: undoableForm(), ...props, undoable });

		await page.getByRole("button", { name: "Delete" }).click();
		await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();

		await expect.poll(() => leaves).toEqual(["/orders"]);
		expect(vi.mocked(toastChange).mock.calls).toEqual([
			["ORD-1 deleted", undo, { updates: undoable.updates }],
		]);
	});
});
