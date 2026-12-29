import { error } from "@sveltejs/kit";
import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import type { BulkAction, BulkResult } from "#lib/components/data-table/bulk-actions.ts";
import { leaves, resetHistoryDialogs } from "#unit/lib/components/fake-history-dialog.svelte.ts";

import Harness, { type Job } from "./bulk-action-bar.test-harness.svelte";
import { visits } from "./fake-navigation.svelte.ts";

// Wider than a phone (but no wider than the test window, where clicks would miss), where the rows are cards (`cards.css`).
beforeEach(() => page.viewport(800, 600));

// Opening a page goes to a fake URL.
vi.mock("$app/state", () => import("./fake-navigation.svelte.ts"));
vi.mock("$app/navigation", async () => ({
	goto: (await import("./fake-navigation.svelte.ts")).goto,
}));
// The table's toolbar (unused here) brings in the saved views: none.
vi.mock("#lib/components/data-table/views.remote.ts", () => import("./fake-views.svelte.ts"));
vi.mock(
	"#lib/components/data-table/table-memory.remote.ts",
	() => import("./fake-table-memory.ts"),
);
// The dialogs open with a history entry of their own, through SvelteKit's router.
vi.mock(
	"#lib/components/history-dialog.svelte.ts",
	() => import("#unit/lib/components/fake-history-dialog.svelte.ts"),
);

beforeEach(resetHistoryDialogs);

const jobs: Job[] = [
	{ id: 1, name: "Boiler service", status: "open" },
	{ id: 2, name: "Chiller repair", status: "done" },
	{ id: 3, name: "Pump check", status: "open" },
];

const done = (result: Partial<BulkResult> = {}): BulkResult => ({
	done: 1,
	skipped: [],
	missing: 0,
	...result,
});

/** An action that runs at once, for the open jobs. */
const close = (run = vi.fn(async () => done())): BulkAction<Job, any> => ({
	id: "close",
	label: () => "Close",
	skip: (job) => (job.status === "done" ? `${job.name} is done` : undefined),
	run,
});

const select = (name: string) =>
	page.getByRole("row").filter({ hasText: name }).getByRole("checkbox").click();

const bar = () => page.getByRole("region", { name: "Actions on the selected rows" });

describe("the action bar", () => {
	test("appears while rows are selected, saying how many", async () => {
		render(Harness, { jobs, actions: [close()] });
		await expect.element(bar()).not.toBeInTheDocument();

		await select("Boiler service");
		await expect.element(bar()).toBeVisible();
		await expect.element(bar().getByText("1 selected")).toBeVisible();

		await select("Pump check");
		await expect.element(bar().getByText("2 selected")).toBeVisible();
	});

	test("announces the count to screen readers", async () => {
		const { container } = render(Harness, { jobs, actions: [close()] });
		const live = container.querySelector('[data-slot="bulk-action-count"]')!;
		expect(live.textContent?.trim()).toBe("");

		await select("Boiler service");
		await expect.poll(() => live.textContent?.trim()).toBe("1 selected");
	});

	test("clears the selection with its button, or Escape", async () => {
		render(Harness, { jobs, actions: [close()] });
		await select("Boiler service");
		await bar().getByRole("button", { name: "Clear selection" }).click();
		await expect.element(bar()).not.toBeInTheDocument();
		await expect.element(page.getByRole("checkbox", { checked: true })).not.toBeInTheDocument();

		await select("Boiler service");
		(bar().getByRole("button", { name: "Close" }).element() as HTMLElement).focus();
		await userEvent.keyboard("{Escape}");
		await expect.element(bar()).not.toBeInTheDocument();
	});

	test("runs an action on the selected rows' ids and reports the result", async () => {
		const run = vi.fn(async () => done({ done: 2 }));
		render(Harness, { jobs, actions: [close(run)] });
		await select("Boiler service");
		await select("Pump check");

		await bar().getByRole("button", { name: "Close" }).click();

		expect(run).toHaveBeenCalledWith({ ids: [1, 3] }, undefined);
		await expect.element(page.getByText("2 updated")).toBeVisible();
		// The selection is cleared.
		await expect.element(bar()).not.toBeInTheDocument();
	});

	test("reports what it skipped, and why", async () => {
		const run = vi.fn(async () =>
			done({ skipped: [{ label: "Chiller repair", reason: "Chiller repair is done" }] }),
		);
		render(Harness, { jobs, actions: [close(run)] });
		await select("Boiler service");
		await select("Chiller repair");

		await bar().getByRole("button", { name: "Close" }).click();

		await expect.element(page.getByText("1 updated, 1 skipped")).toBeVisible();
		await expect.element(page.getByText("Chiller repair is done")).toBeVisible();
	});

	test("disables an action that applies to none of the selected rows, saying why", async () => {
		const run = vi.fn(async () => done());
		render(Harness, { jobs, actions: [close(run)] });
		await select("Chiller repair");

		const button = bar().getByRole("button", { name: "Close" });
		await expect.element(button).toHaveAttribute("aria-disabled", "true");
		await expect.element(button).toHaveAccessibleDescription("Chiller repair is done");
		await button.click({ force: true });
		expect(run).not.toHaveBeenCalled();

		// With a row it applies to, it's enabled again.
		await select("Pump check");
		await expect.element(button).not.toHaveAttribute("aria-disabled");
	});

	test("asks first when the action wants confirming, then runs it", async () => {
		const run = vi.fn(async () => done({ done: 2 }));
		const remove: BulkAction<Job, any> = {
			id: "delete",
			label: () => "Delete",
			destructive: true,
			skip: (job) => (job.status === "done" ? `${job.name} is done` : undefined),
			confirm: { title: (count) => `Delete ${count} jobs?`, description: () => "For good." },
			run,
			done: ({ count }) => `${count} deleted`,
		};
		render(Harness, { jobs, actions: [remove] });
		await select("Boiler service");
		await select("Chiller repair");

		await bar().getByRole("button", { name: "Delete" }).click();
		const dialog = page.getByRole("alertdialog");
		await expect.element(dialog.getByText("Delete 2 jobs?")).toBeVisible();
		await expect
			.element(dialog.getByText("Applies to 1 of the 2 selected; the others are skipped."))
			.toBeVisible();
		expect(run).not.toHaveBeenCalled();

		await dialog.getByRole("button", { name: "Delete" }).click();
		expect(run).toHaveBeenCalledWith({ ids: [1, 2] }, undefined);
		await expect.element(page.getByText("2 deleted")).toBeVisible();
		await expect.element(dialog).not.toBeInTheDocument();
	});

	test("asks for a parameter that is a text, which can't be blank", async () => {
		const run = vi.fn(async () => done());
		const restore: BulkAction<Job, any> = {
			id: "restore",
			label: () => "Restore",
			parameter: { label: () => "Reason", title: (count) => `Restore ${count}?`, maxLength: 20 },
			run,
		};
		render(Harness, { jobs, actions: [restore] });
		await select("Boiler service");

		await bar().getByRole("button", { name: "Restore" }).click();
		const dialog = page.getByRole("alertdialog");
		const confirm = dialog.getByRole("button", { name: "Restore" });
		await dialog.getByLabelText("Reason").fill("  ");
		await expect.element(confirm).toBeDisabled();
		await dialog.getByLabelText("Reason").fill("By phone");
		await confirm.click();

		expect(run).toHaveBeenCalledWith({ ids: [1] }, "By phone");
	});

	test("asks for an action's parameter, from options it loads", async () => {
		const run = vi.fn(async () => done());
		const assign: BulkAction<Job, any> = {
			id: "assign",
			label: () => "Assign",
			parameter: {
				label: () => "Engineer",
				title: (count) => `Assign ${count} jobs`,
				options: async () => [
					{ value: "7", label: "Anna" },
					{ value: "8", label: "Bram" },
				],
			},
			run,
		};
		render(Harness, { jobs, actions: [assign] });
		await select("Boiler service");

		await bar().getByRole("button", { name: "Assign" }).click();
		const dialog = page.getByRole("alertdialog");
		const apply = dialog.getByRole("button", { name: "Apply" });
		await expect.element(apply).toBeDisabled();
		await dialog.getByLabelText("Engineer").selectOptions("Bram");
		await apply.click();

		expect(run).toHaveBeenCalledWith({ ids: [1] }, "8");
	});

	test("puts actions beyond the first few in a menu", async () => {
		const actions = ["One", "Two", "Three", "Four"].map((name): BulkAction<Job, any> => ({
			id: name,
			label: () => name,
			run: async () => done(),
		}));
		render(Harness, { jobs, actions });
		await select("Boiler service");

		await expect.element(bar().getByRole("button", { name: "One" })).toBeVisible();
		await expect.element(bar().getByRole("button", { name: "Two" })).toBeVisible();
		await expect.element(bar().getByRole("button", { name: "Three" })).not.toBeInTheDocument();
		await bar().getByRole("button", { name: "More actions" }).click();
		await expect.element(page.getByRole("menuitem", { name: "Three" })).toBeVisible();
		await expect.element(page.getByRole("menuitem", { name: "Four" })).toBeVisible();
	});

	test("opens the page a result points to", async () => {
		render(Harness, { jobs, actions: [close(vi.fn(async () => done({ href: "/invoices/1" })))] });
		await select("Boiler service");
		await bar().getByRole("button", { name: "Close" }).click();
		await expect.poll(() => visits.at(-1)?.url).toBe("/invoices/1");
	});

	test("opens the page a result points to from its dialog, in place of the dialog", async () => {
		const invoice: BulkAction<Job, any> = {
			id: "invoice",
			label: () => "Invoice",
			confirm: { title: (count) => `Invoice ${count} jobs?`, description: () => "One invoice." },
			run: async () => done({ href: "/invoices/1" }),
		};
		render(Harness, { jobs, actions: [invoice] });
		await select("Boiler service");

		await bar().getByRole("button", { name: "Invoice" }).click();
		await page.getByRole("alertdialog").getByRole("button", { name: "Invoice" }).click();

		await expect.poll(() => leaves).toEqual(["/invoices/1"]);
		await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
		await expect.element(bar()).not.toBeInTheDocument();
	});

	test("shows a refusal of the whole action", async () => {
		const run = vi.fn(async () => error(400, "Select orders of one customer"));
		render(Harness, { jobs, actions: [close(run)] });
		await select("Boiler service");
		await bar().getByRole("button", { name: "Close" }).click();
		await expect.element(page.getByText("Select orders of one customer")).toBeVisible();
	});
});

describe("on a single row, from its menu", () => {
	const menuOf = async (name: string) => {
		await page.getByRole("button", { name: `Actions for ${name}` }).click();
		return page.getByRole("menu");
	};

	test("Delete follows its job when the rows shift and closes if it disappears", async () => {
		const run = vi.fn(async () => done());
		const remove: BulkAction<Job, any> = {
			id: "delete",
			label: () => "Delete",
			destructive: true,
			run,
		};
		const { rerender } = render(Harness, { jobs, actions: [remove] });
		const menu = await menuOf("Chiller repair");
		const choice = menu.getByRole("menuitem", { name: "Delete" });
		await expect.element(choice).toBeVisible();
		await rerender({ jobs: jobs.slice(1).map((job) => ({ ...job })) });
		await choice.click();
		expect(run).toHaveBeenCalledWith({ ids: [2] }, undefined);
		await menuOf("Chiller repair");
		await expect.element(choice).toBeVisible();
		await rerender({ jobs: jobs.slice(2) });
		await expect.element(menu).not.toBeInTheDocument();
		expect(run).toHaveBeenCalledOnce();
	});

	test("offers the actions that apply to the row, and runs one on it alone", async () => {
		const run = vi.fn(async () => done());
		render(Harness, { jobs, actions: [close(run)] });
		// Another row selected, which the row's action leaves as it is.
		await select("Pump check");

		const menu = await menuOf("Boiler service");
		await menu.getByRole("menuitem", { name: "Close" }).click();

		expect(run).toHaveBeenCalledWith({ ids: [1] }, undefined);
		await expect.element(page.getByText("Boiler service updated")).toBeVisible();
		await expect.element(bar().getByText("1 selected")).toBeVisible();
	});

	test("leaves out the actions that don't apply to the row, or opt out of rows", async () => {
		const merge: BulkAction<Job, any> = {
			...close(),
			id: "merge",
			label: () => "Merge",
			row: false,
		};
		render(Harness, { jobs, actions: [close(), merge] });

		const menu = await menuOf("Chiller repair");
		await expect.element(menu.getByText("Chiller repair")).toBeVisible();
		expect(menu.getByRole("menuitem").elements()).toHaveLength(0);
	});

	test("asks first, naming the row, when the action wants confirming", async () => {
		const run = vi.fn(async () => done());
		const remove: BulkAction<Job, any> = {
			id: "delete",
			label: () => "Delete",
			destructive: true,
			confirm: { title: (count) => `Delete ${count} jobs?`, description: () => "For good." },
			run,
			done: ({ count }) => `${count} deleted`,
		};
		render(Harness, { jobs, actions: [remove] });

		const menu = await menuOf("Pump check");
		await menu.getByRole("menuitem", { name: "Delete" }).click();
		const dialog = page.getByRole("alertdialog");
		await expect.element(dialog.getByText("Delete: Pump check")).toBeVisible();
		await expect.element(dialog.getByText("For good.")).toBeVisible();
		expect(run).not.toHaveBeenCalled();

		await dialog.getByRole("button", { name: "Delete" }).click();
		expect(run).toHaveBeenCalledWith({ ids: [3] }, undefined);
		await expect.element(page.getByText("Pump check deleted")).toBeVisible();
	});

	test("says why the server skipped the row", async () => {
		const run = vi.fn(async () =>
			done({ done: 0, skipped: [{ label: "Boiler service", reason: "Boiler service is locked" }] }),
		);
		render(Harness, { jobs, actions: [close(run)] });

		const menu = await menuOf("Boiler service");
		await menu.getByRole("menuitem", { name: "Close" }).click();
		await expect.element(page.getByText("Boiler service is locked")).toBeVisible();
	});
});

test("an open status select follows its job when the rows shift and closes if it disappears", async () => {
	const onstatus = vi.fn();
	const openJobs = jobs.map((job) => ({ ...job, status: "open" as const }));
	const { rerender } = render(Harness, { jobs: openJobs, actions: [], onstatus });
	const trigger = page.getByRole("button", { name: "Status of Chiller repair: open" });
	const choice = page.getByRole("option", { name: "done" });
	await trigger.click();
	await expect.element(choice).toBeVisible();
	await rerender({ jobs: openJobs.slice(1).map((job) => ({ ...job })) });
	await choice.click();
	expect(onstatus).toHaveBeenCalledWith(2, "done");
	await trigger.click();
	await expect.element(choice).toBeVisible();
	await rerender({ jobs: openJobs.slice(2) });
	await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
	expect(onstatus).toHaveBeenCalledOnce();
});

test("the table shows the new values of rows that come back changed, e.g. after an action", async () => {
	const { rerender } = render(Harness, { jobs, actions: [close()] });
	await expect.element(page.getByRole("row", { name: /Boiler service open/ })).toBeVisible();
	await rerender({ jobs: jobs.map((job) => ({ ...job, status: "done" as const })) });
	await expect.element(page.getByRole("row", { name: /Boiler service done/ })).toBeVisible();
});

describe("in a server-side table", () => {
	const where = { q: "pump", filters: { status: ["open"] } };
	const matching = { where, key: "status=open", count: 40 };

	test("with every row loaded selected, offers to select all matching rows, and acts on them", async () => {
		const run = vi.fn(async () => done({ done: 40 }));
		render(Harness, { jobs, actions: [close(run)], matching });

		await select("Boiler service");
		const selectAll = bar().getByRole("button", { name: "Select all 40 matching" });
		await expect.element(selectAll).not.toBeInTheDocument();

		await page.getByRole("checkbox", { name: "Select all loaded rows" }).click();
		await selectAll.click();
		await expect.element(bar().getByText("All 40 matching selected")).toBeVisible();
		// The shown rows don't decide what it applies to then.
		await expect
			.element(bar().getByRole("button", { name: "Close" }))
			.not.toHaveAttribute("aria-disabled");

		await bar().getByRole("button", { name: "Close" }).click();
		expect(run).toHaveBeenCalledWith({ matching: where }, undefined);
	});

	test("reselecting a row only restores the loaded selection, not all matches", async () => {
		const run = vi.fn(async () => done());
		render(Harness, { jobs, actions: [close(run)], matching });
		await page.getByRole("checkbox", { name: "Select all loaded rows" }).click();
		await bar().getByRole("button", { name: "Select all 40 matching" }).click();
		await select("Pump check");
		await expect.element(bar().getByText("2 selected")).toBeVisible();
		await select("Pump check");
		await expect.element(bar().getByText("3 selected")).toBeVisible();
		await bar().getByRole("button", { name: "Close" }).click();
		expect(run).toHaveBeenCalledWith({ ids: [1, 2, 3] }, undefined);
	});

	test("an action that can't act on all matching rows is disabled for them", async () => {
		const once: BulkAction<Job, any> = { ...close(), matching: false };
		render(Harness, { jobs, actions: [once], matching });
		await page.getByRole("checkbox", { name: "Select all loaded rows" }).click();
		await expect
			.element(bar().getByRole("button", { name: "Close" }))
			.not.toHaveAttribute("aria-disabled");
		await bar().getByRole("button", { name: "Select all 40 matching" }).click();
		await expect
			.element(bar().getByRole("button", { name: "Close" }))
			.toHaveAttribute("aria-disabled", "true");
	});
});
