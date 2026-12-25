import { goto } from "$app/navigation";
import type { RemoteForm } from "$app/server";
import { toast } from "svelte-sonner";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import type { UndoableDeletion } from "#lib/activity/undo.ts";
import DeleteDialog from "#lib/components/form/delete-dialog.svelte";
import { toastChange } from "#lib/components/undo/undo-toast.ts";
import { resetHistoryDialogs } from "#unit/lib/components/fake-history-dialog.svelte.ts";

import DeleteDialogHarness from "./delete-dialog.test-harness.svelte";
import { fakeIdForm } from "./fake-form.ts";

// The dialog opens with a history entry of its own, through SvelteKit's router, which a component
// test hasn't got.
vi.mock(
	"#lib/components/history-dialog.svelte.ts",
	() => import("#unit/lib/components/fake-history-dialog.svelte.ts"),
);

vi.mock("#lib/components/undo/undo-toast.ts", () => ({ toastChange: vi.fn() }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

beforeEach(() => {
	resetHistoryDialogs();
	for (const mock of [toastChange, goto, toast.error]) vi.mocked(mock).mockReset();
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

test("a trigger of its own opens the question, in place of the button", async () => {
	render(DeleteDialogHarness, { form: fakeIdForm(), ...props });
	expect(page.getByRole("button", { name: "Delete" }).elements()).toHaveLength(0);

	await page.getByRole("button", { name: "Ask" }).click();
	await expect
		.element(page.getByRole("alertdialog").getByText("Delete this customer?"))
		.toBeVisible();
});

describe("a deletion that can be undone", () => {
	const undo = { token: "t", records: 1, runsFor: 30_000 };
	const undoable = { done: "ORD-1 deleted", updates: () => [] };
	const undoableForm = (options: Parameters<typeof fakeIdForm>[0] = {}) =>
		fakeIdForm({ result: { location: "/orders", undo }, ...options }) as RemoteForm<
			{ id: string },
			UndoableDeletion
		>;
	const button = () => page.getByRole("button", { name: "Delete" });

	test("asks nothing, and goes where the form says with a toast that offers Undo", async () => {
		const onsubmit = vi.fn();
		const onupdates = vi.fn();
		const going = Promise.withResolvers<void>();
		vi.mocked(goto).mockReturnValue(going.promise);
		render(DeleteDialog, { form: undoableForm({ onsubmit, onupdates }), id: "42", undoable });

		await button().click();

		expect(page.getByRole("alertdialog").elements()).toHaveLength(0);
		await expect.poll(() => vi.mocked(goto).mock.calls).toEqual([["/orders"]]);
		expect(Object.fromEntries(onsubmit.mock.calls[0][0])).toEqual({ id: "42" });
		expect(onupdates.mock.calls).toEqual([[]]);
		expect(vi.mocked(toastChange).mock.calls).toEqual([
			["ORD-1 deleted", undo, { updates: undoable.updates, sentAt: expect.any(Number) }],
		]);
		// Gone, so it can't be pressed again on the way to the list.
		await expect.element(page.getByRole("button", { name: "Loading Delete" })).toBeDisabled();
		going.resolve();
	});

	test("says why the server refused, and stays", async () => {
		render(DeleteDialog, {
			form: undoableForm({ issues: ["ORD-1 is invoiced."] }),
			id: "42",
			undoable,
		});

		await button().click();

		await expect.poll(() => vi.mocked(toast.error).mock.calls).toEqual([["ORD-1 is invoiced."]]);
		expect(goto).not.toHaveBeenCalled();
		expect(toastChange).not.toHaveBeenCalled();
		await expect.element(button()).toBeEnabled();
	});

	test("a trigger of its own deletes, in place of the button", async () => {
		const onsubmit = vi.fn();
		render(DeleteDialogHarness, { form: undoableForm({ onsubmit }), id: "42", undoable });
		expect(button().elements()).toHaveLength(0);

		await page.getByRole("button", { name: "Ask" }).click();
		await expect.poll(() => vi.mocked(goto).mock.calls).toEqual([["/orders"]]);
		expect(Object.fromEntries(onsubmit.mock.calls[0][0])).toEqual({ id: "42" });
	});

	test("without a script its button does nothing, as nothing would offer Undo", async () => {
		render(DeleteDialog, { form: undoableForm(), id: "42", undoable });
		await expect.element(button()).toHaveAttribute("type", "button");
	});
});
