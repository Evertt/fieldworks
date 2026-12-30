/** Checklist moves send either the point id or the template and group, including an unnamed group. */
import { toast } from "svelte-sonner";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import PointsCard from "#modules/checklists/detail/points-card.svelte";

const moves = vi.hoisted(() => ({ send: vi.fn(), issues: [] as string[] }));
vi.mock("svelte-sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("#modules/checklists/templates.remote.ts", async () => {
	const { fakeForm, fakeIdForm } = await import("#unit/lib/components/form/fake-form.ts");
	const options = {
		issues: moves.issues,
		onsubmit: (data: FormData) => moves.send(Object.fromEntries(data)),
	};
	return {
		shiftGroup: {
			for: () =>
				fakeForm<{ templateId: string; group: string; direction: string }>(
					["templateId", "group", "direction"],
					options,
				),
		},
		shiftPoint: {
			for: () => fakeForm<{ id: string; direction: string }>(["id", "direction"], options),
		},
		createPoint: { for: () => fakeIdForm() },
		savePoint: { for: () => fakeIdForm() },
		removePoint: { for: () => fakeIdForm() },
	};
});

const props = {
	templateId: 7,
	points: [
		{ id: 8, group: "", text: "Check wiring", position: 1 },
		{ id: 9, group: "Door", text: "Check lock", position: 2 },
	],
	canChange: true,
};

const button = (name: string) => page.getByRole("button", { name, exact: true });

beforeEach(() => {
	moves.send.mockReset();
	moves.issues.length = 0;
	vi.mocked(toast.error).mockClear();
});

test("keyboard moves identify the group and template, including an empty group", async () => {
	await render(PointsCard, props);
	await expect.element(button("Move group No group up")).toBeDisabled();
	await expect.element(button("Move group Door down")).toBeDisabled();
	button("Move group No group down").element().focus();
	await userEvent.keyboard("{Enter}");
	button("Move group Door up").element().focus();
	await userEvent.keyboard(" ");
	expect(moves.send.mock.calls).toEqual([
		[{ templateId: "7", group: "", direction: "down" }],
		[{ templateId: "7", group: "Door", direction: "up" }],
	]);
});

test("point bounds follow the whole template, including moves across groups", async () => {
	await render(PointsCard, props);
	await expect.element(button("Move point 1 up")).toBeDisabled();
	await expect.element(button("Move point 2 down")).toBeDisabled();
	await button("Move point 1 down").click();
	await button("Move point 2 up").click();
	expect(moves.send.mock.calls).toEqual([
		[{ id: "8", direction: "down" }],
		[{ id: "9", direction: "up" }],
	]);
});

test("a refusal is visible even though all move fields are hidden", async () => {
	moves.issues.push("Template retired");
	await render(PointsCard, props);
	await button("Move group Door up").click();
	await expect.poll(() => vi.mocked(toast.error).mock.calls).toEqual([["Template retired"]]);
});

test("a read-only template offers no moves", async () => {
	await render(PointsCard, { ...props, canChange: false });
	await expect.element(page.getByText("Check wiring")).toBeVisible();
	expect(page.getByRole("button", { name: /^Move / }).elements()).toHaveLength(0);
});
