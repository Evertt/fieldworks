import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import FollowUp from "#routes/(mobile)/(engineer)/my/follow-up.svelte";
import { resetHistoryDialogs } from "#unit/lib/components/fake-history-dialog.svelte.ts";
import { fakeForm } from "#unit/lib/components/form/fake-form.ts";

const { issues, save } = vi.hoisted(() => ({ issues: [] as string[], save: vi.fn() }));
vi.mock(
	"#lib/components/history-dialog.svelte.ts",
	() => import("#unit/lib/components/fake-history-dialog.svelte.ts"),
);
vi.mock("#lib/orders/remotes.ts", () => ({ getOrderTypes: async () => ({}) }));
vi.mock("#routes/(mobile)/(engineer)/my/follow-up.remote.ts", () => ({
	getFollowUpOptions: async () => ({ photos: [], materials: [] }),
	followUp: {
		for: () =>
			fakeForm(
				[
					"id",
					"kind",
					"sourceOrderId",
					"pointId",
					"clientKey",
					"customerId",
					"siteId",
					"description",
					"priority",
					"estimatedMinutes",
					"type",
					"photoIds",
					"materialIds",
				],
				{ issues, onsubmit: save, result: "ORD-17" },
			),
	},
}));

beforeEach(() => {
	resetHistoryDialogs();
	issues.length = 0;
	save.mockReset();
});

test("cancel and refusal keep the follow-up available, a confirmed number acknowledges it once", async () => {
	const oncreated = vi.fn();
	const clientKey = crypto.randomUUID();
	await render(FollowUp, {
		props: {
			kind: "unit",
			id: 17,
			customerId: 2,
			description: "Replace seal",
			context: "D-17",
			request: { oncreated, clientKey },
		},
	});
	const dialog = page.getByRole("dialog");
	const open = page.getByRole("button", { name: "Add follow-up work" });
	const submit = dialog.getByRole("button", { name: "Save", exact: true });
	await open.click();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect.element(dialog).not.toBeInTheDocument();
	expect(oncreated).not.toHaveBeenCalled();
	await open.click();
	const description = dialog.getByRole("textbox", { name: "Description" });
	await description.fill("Repair the bottom seal");
	issues.push("Please check the request");
	await submit.click();
	expect(save).toHaveBeenCalledTimes(1);
	expect(save.mock.calls[0][0].get("clientKey")).toBe(clientKey);
	await expect.element(description).toHaveValue("Repair the bottom seal");
	await expect.element(dialog).toBeVisible();
	expect(oncreated).not.toHaveBeenCalled();
	issues.length = 0;
	await submit.click();
	await expect.element(dialog).not.toBeInTheDocument();
	expect(save.mock.calls[1][0].get("description")).toBe("Repair the bottom seal");
	expect(oncreated).toHaveBeenCalledExactlyOnceWith("ORD-17", expect.any(Number));
	await expect.element(open).toBeVisible();
});
