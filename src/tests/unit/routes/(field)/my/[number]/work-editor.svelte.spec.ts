import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { fakeForm } from "#unit/lib/components/form/fake-form.ts";
import {
	dutchExplanation,
	fakeWorkDraftProvider,
} from "#unit/lib/orders/server/fake-work-draft.test-support.ts";

import Harness from "./work-editor.test-harness.svelte";

const { propose, save, issues } = vi.hoisted(() => ({
	propose: vi.fn(),
	save: vi.fn(),
	issues: [] as string[],
}));
vi.mock("#routes/(field)/my/work-draft.remote.ts", () => ({ proposeWorkPerformed: propose }));
vi.mock("#routes/(field)/my/portal.remote.ts", () => ({
	checkCompletion: vi.fn(),
	saveWorkPerformed: {
		for: () =>
			fakeForm(["id", "customerId", "owner", "revision", "text"], { issues, onsubmit: save }),
	},
}));

const offer = { limit: 2000, engineerId: 7 };
const heading = page.getByText("Tell us what you did");
const input = page.getByRole("textbox", { name: "Your explanation" });
const report = page.getByRole("textbox", { name: "Work performed" });
const button = (name: string) => page.getByRole("button", { name, exact: true });
const suggest = page.getByRole("button", { name: /Suggest wording/ });
const publish = button("Save work performed");
const applied = "Twee looprollen vervangen en rails gesmeerd.";
const follow = "Volgende keer de onderste afdichting vervangen.";
const example = async () => ({
	kind: "draft",
	...JSON.parse(
		await fakeWorkDraftProvider(
			{
				text: dutchExplanation,
				language: "nl",
				units: [],
				parts: [],
			},
			new AbortController().signal,
		),
	),
});

beforeEach(() => {
	save.mockReset();
	propose.mockReset();
	issues.length = 0;
});

async function start() {
	const onfollowup = vi.fn();
	const component = await render(Harness, { assistance: offer, onfollowup });
	await heading.click();
	await input.fill(dutchExplanation);
	await suggest.click();
	return { component, onfollowup };
}

test("an older server or disabled generation leaves the ordinary editor alone", async () => {
	render(Harness, { onfollowup: vi.fn() });
	await expect.element(heading).not.toBeInTheDocument();
	await report.fill("Adjusted stops.");
	await publish.click();
	expect(save.mock.calls[0][0].get("text")).toBe("Adjusted stops.");
	expect(propose).not.toHaveBeenCalled();
});

test("with modules off, apply only the work and keep both texts through dismissal and a refused save", async () => {
	issues.push("Please retry");
	propose.mockResolvedValue({ ...(await example()), findings: [], times: [] });
	const { onfollowup } = await start();
	expect(propose).toHaveBeenCalledWith({
		id: 17,
		customerId: 2,
		owner: "crew",
		text: dutchExplanation,
	});
	expect(input.element().closest("[data-private]")).not.toBeNull();
	await expect.element(page.getByText(applied, { exact: true })).toBeVisible();
	await expect.element(page.getByText(follow, { exact: true })).toBeVisible();
	await expect.element(report).toHaveValue("");
	await expect.element(publish).toBeDisabled();
	await button("Add follow-up work").click();
	expect(onfollowup).toHaveBeenCalledOnce();
	await expect.element(button("Your explanation")).toBeVisible();
	await button("Discard suggestion").click();
	await expect.element(button("Your explanation")).not.toBeInTheDocument();
	await expect.element(report).toHaveValue("");
	await heading.click();
	await heading.click();
	await expect.element(input).toHaveValue(dutchExplanation);
	await suggest.click();
	await button("Apply").click();
	await expect.element(report).toHaveValue(applied);
	await expect.element(report).toHaveFocus();
	expect(save).not.toHaveBeenCalled();
	const corrected = "D-17. " + applied;
	await report.fill(corrected);
	await publish.click();
	await expect.element(report).toHaveValue(corrected);
	await expect.element(input).toHaveValue(dutchExplanation);
	issues.length = 0;
	await publish.click();
	expect(save).toHaveBeenCalledTimes(2);
	for (const [data] of save.mock.calls) {
		expect(Object.fromEntries(data)).toEqual({
			id: "17",
			customerId: "2",
			owner: "crew",
			revision: "3",
			text: corrected,
		});
	}
});

test("a manual edit during generation wins until explicitly replaced, time is only a hint", async () => {
	const request = Promise.withResolvers<unknown>();
	propose.mockReturnValue(request.promise);
	await start();
	await report.fill("My own report");
	request.resolve(await example());
	await expect.element(page.getByText(/No extra time has been added/)).toBeVisible();
	await expect.element(report).toHaveValue("My own report");
	await button("Replace report text").click();
	await expect.element(report).toHaveValue(applied);
	expect(save).not.toHaveBeenCalled();
});

test("editing the explanation or changing engineers invalidates a late response", async () => {
	const first = Promise.withResolvers<unknown>();
	const second = Promise.withResolvers<unknown>();
	propose.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
	const { component } = await start();
	await input.fill("Door 18");
	await input.fill(dutchExplanation);
	await expect.element(suggest).toBeEnabled();
	await suggest.click();
	first.resolve(await example());
	await expect.element(suggest).toBeDisabled();
	await expect.element(button("Apply")).not.toBeInTheDocument();
	await component.rerender({ assistance: { ...offer, engineerId: 8 } });
	second.resolve(await example());
	await heading.click();
	await expect.element(input).toHaveValue("");
	await expect.element(button("Apply")).not.toBeInTheDocument();
	await expect.element(report).toHaveValue("");
});

test("a fallback never copies the raw explanation into the shared report", async () => {
	propose.mockResolvedValue({ kind: "plain", text: dutchExplanation });
	await start();
	await expect.element(page.getByText(/No suggestion available/)).toBeVisible();
	await expect.element(report).toHaveValue("");
	await expect.element(input).toHaveValue(dutchExplanation);
	await expect.element(suggest).toBeEnabled();
	await heading.click();
	await button("Your explanation").click();
	await expect.element(input).toBeVisible();
	await button("Discard changes").click();
	await expect.element(input).toHaveValue("");
	await expect.element(button("Your explanation")).not.toBeInTheDocument();
});
