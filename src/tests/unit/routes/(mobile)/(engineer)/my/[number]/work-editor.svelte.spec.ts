import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { fakeForm } from "#unit/lib/components/form/fake-form.ts";
import {
	dutchExplanation,
	fakeWorkDraftProvider,
} from "#unit/lib/orders/server/fake-work-draft.test-support.ts";

import Harness from "./work-editor.test-harness.svelte";

const { propose, prepare, record, save, issues } = vi.hoisted(() => ({
	propose: vi.fn(),
	prepare: vi.fn(),
	record: vi.fn(),
	save: vi.fn(),
	issues: [] as string[],
}));
vi.mock("#routes/(mobile)/(engineer)/my/work-draft.remote.ts", () => ({
	prepareServiceReport: prepare,
	recordReportTrial: record,
	proposeWorkPerformed: propose,
}));
let answered: Promise<void> | undefined;
vi.mock("#routes/(mobile)/(engineer)/my/engineer.remote.ts", () => ({
	checkCompletion: vi.fn(),
	saveWorkPerformed: {
		for: () =>
			fakeForm(["id", "customerId", "owner", "revision", "text"], {
				issues,
				onsubmit: save,
				answered,
			}),
	},
}));

const offer = { limit: 2000, engineerId: 7 };
const heading = page.getByText("Tell us what you did");
const input = page.getByRole("textbox", { name: "Your explanation" });
const report = page.getByRole("textbox", { name: "Work performed" });
const button = (name: string) => page.getByRole("button", { name, exact: true });
const suggest = page.getByRole("button", { name: /Get suggestions/ });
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
	answered = undefined;
	save.mockReset();
	propose.mockReset();
	prepare.mockReset();
	record.mockReset().mockResolvedValue(undefined);
	issues.length = 0;
});

async function start(assistance = offer, revision = 0) {
	const onfollowup = vi.fn();
	const component = await render(Harness, { assistance, revision, onfollowup });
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
	expect(record).not.toHaveBeenCalled();
});

test("a report-only offer from an older server cannot start a full request", async () => {
	render(Harness, { assistance: { ...offer, pilot: true }, onfollowup: vi.fn() });
	await expect.element(heading).not.toBeInTheDocument();
	await expect.element(report).toBeEnabled();
	expect(propose).not.toHaveBeenCalled();
});

test("with modules off, apply only the work and keep both texts through dismissal and a refused save", async () => {
	issues.push("Please retry");
	propose.mockResolvedValue({ ...(await example()), findings: [], times: [] });
	const { onfollowup } = await start(offer, 3);
	expect(propose).toHaveBeenCalledWith({
		id: 17,
		customerId: 2,
		owner: "crew",
		text: dutchExplanation,
	});
	await expect.element(input).not.toBeInTheDocument();
	await expect.element(page.getByText("View explanation")).toHaveFocus();
	await page.getByText("View explanation").click();
	await expect.element(page.getByText(/Use fictional examples/)).toBeVisible();
	expect(input.element().closest("[data-private]")).not.toBeNull();
	await expect.element(input).toHaveValue(dutchExplanation);
	await page.getByText("View explanation").click();
	await expect.element(page.getByText(applied, { exact: true })).toBeVisible();
	await expect.element(page.getByText(follow, { exact: true })).toBeVisible();
	await expect.element(report).toHaveValue("");
	await expect.element(publish).toBeDisabled();
	await page.getByRole("button", { name: /Add follow-up work/ }).click();
	expect(onfollowup).toHaveBeenCalledExactlyOnceWith({
		description: follow,
		unitId: undefined,
		request: { clientKey: expect.any(String), oncreated: expect.any(Function) },
	});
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
	await expect.element(page.getByRole("form", { name: "Work done" })).toHaveFocus();
	await expect.element(button("Apply")).not.toBeInTheDocument();
	await expect.element(page.getByText("For the work order")).not.toBeInTheDocument();
	expect(save).not.toHaveBeenCalled();
	const corrected = "D-17. " + applied;
	await report.fill(corrected);
	await publish.click();
	await expect.element(report).toHaveValue(corrected);
	await page.getByText("View explanation").click();
	await expect.element(input).toHaveValue(dutchExplanation);
	issues.length = 0;
	await publish.click();
	expect(save).toHaveBeenCalledTimes(2);
	expect(record).not.toHaveBeenCalled();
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

const pilot = { ...offer, pilot: "full" } as const;
const visit = { id: 17, customerId: 2, owner: "crew" };
const wording = {
	kind: "draft",
	report: applied,
	work: [],
	followUp: [],
	parts: [],
	findings: [],
	times: [],
};

test("the pilot explains the transfer and times retries from first input", async ({
	onTestFinished,
}) => {
	const now = vi.spyOn(performance, "now").mockReturnValue(1000);
	onTestFinished(() => now.mockRestore());
	const component = await render(Harness, { assistance: pilot, onfollowup: vi.fn() });
	await heading.click();
	await expect.element(page.getByText(/Use fictional examples/)).not.toBeInTheDocument();
	await expect
		.element(
			page.getByText(
				/Anthropic receives your explanation, app language, equipment with serial numbers and matching product details/,
			),
		)
		.toBeVisible();
	await expect.element(page.getByText(/Omit names and addresses/)).toBeVisible();
	await input.fill(dutchExplanation);
	expect(propose).not.toHaveBeenCalled();
	expect(record).not.toHaveBeenCalled();
	now.mockReturnValue(5000);
	propose.mockResolvedValueOnce({ kind: "plain" }).mockResolvedValue(wording);
	await suggest.click();
	await expect.element(page.getByText(/No suggestion available/)).toBeVisible();
	await suggest.click();
	expect(propose).toHaveBeenLastCalledWith({ ...visit, pilot: "full", text: dutchExplanation });
	await expect.element(report).toHaveValue("");
	await button("Apply").click();
	await expect.element(report).toHaveValue(applied);
	expect(record).toHaveBeenCalledExactlyOnceWith({
		...visit,
		event: "applied",
		mode: "assisted",
		seconds: 4,
	});
	await component.rerender({ assistance: { ...pilot } });
	issues.push("Please retry");
	await publish.click();
	expect(record).toHaveBeenCalledTimes(1);
	issues.length = 0;
	now.mockReturnValue(13000);
	await publish.click();
	expect(record).toHaveBeenCalledTimes(2);
	expect(record).toHaveBeenLastCalledWith({
		...visit,
		event: "saved",
		mode: "assisted",
		seconds: 12,
	});
});

test("editing applied wording counts even if recording the application failed", async () => {
	propose.mockResolvedValue(wording);
	record.mockRejectedValueOnce(new Error("Offline"));
	await start(pilot);
	await button("Apply").click();
	await report.fill("Changed wording.");
	await publish.click();
	expect(save.mock.calls[0][0].get("text")).toBe("Changed wording.");
	expect(record).toHaveBeenLastCalledWith({
		...visit,
		event: "saved",
		mode: "edited",
		seconds: expect.any(Number),
	});
});

test("the pilot measures the submitted report and leaves later edits alone", async () => {
	const response = Promise.withResolvers<void>();
	answered = response.promise;
	propose.mockResolvedValue(wording);
	await start(pilot);
	await button("Apply").click();
	await publish.click();
	await report.fill("Added while saving.");
	expect(record).toHaveBeenCalledTimes(1);
	response.resolve();
	await expect.poll(() => record.mock.calls.length).toBe(2);
	expect(record).toHaveBeenLastCalledWith({
		...visit,
		event: "saved",
		mode: "assisted",
		seconds: expect.any(Number),
	});
	await expect.element(report).toHaveValue("Added while saving.");
	await publish.click();
	expect(save).toHaveBeenCalledTimes(2);
	expect(record).toHaveBeenCalledTimes(2);
});

test("only the first manual report on a job enters the baseline", async () => {
	const component = await render(Harness, { assistance: pilot, onfollowup: vi.fn() });
	await report.fill("First report.");
	await publish.click();
	await report.fill("Typo fixed.");
	await publish.click();
	await component.rerender({ orderId: 18, text: "Existing report.", revision: 3 });
	await report.fill("Edited on another day.");
	await publish.click();
	await component.rerender({ orderId: 19, text: "", revision: 5 });
	await report.fill("Replaced a cleared report.");
	await publish.click();
	expect(save).toHaveBeenCalledTimes(4);
	expect(record).toHaveBeenCalledExactlyOnceWith({
		...visit,
		event: "saved",
		mode: "manual",
		seconds: expect.any(Number),
	});
});

test("dismissing a suggestion before writing by hand counts as fallback", async () => {
	propose.mockResolvedValue(wording);
	await start(pilot);
	await button("Discard suggestion").click();
	await input.fill("Corrected explanation");
	await report.fill("My own text.");
	await publish.click();
	expect(record.mock.calls.map(([sample]) => sample)).toEqual([
		{ ...visit, event: "dismissed", mode: "fallback", seconds: expect.any(Number) },
		{ ...visit, event: "saved", mode: "fallback", seconds: expect.any(Number) },
	]);
});

test("only a proposal with report text counts towards report dismissals", async () => {
	const { followUp } = await example();
	propose.mockResolvedValue({ ...wording, report: "", followUp });
	const { onfollowup } = await start(pilot);
	await expect.element(page.getByText(follow, { exact: true })).toBeVisible();
	await expect.element(button("Apply")).not.toBeInTheDocument();
	await button("Discard suggestion").click();
	expect(record).not.toHaveBeenCalled();
	expect(onfollowup).not.toHaveBeenCalled();
});

test("preview, apply and save the same labelled report, including line breaks", async () => {
	const labelled = "Deur 17: Rails gesmeerd.\nDeur 18: Twee looprollen vervangen.";
	propose.mockResolvedValue({ ...(await example()), report: labelled });
	await start();
	await expect.element(page.getByText(labelled)).toBeVisible();
	await button("Apply").click();
	await expect.element(report).toHaveValue(labelled);
	await publish.click();
	expect(save.mock.calls[0][0].get("text")).toBe(labelled);
});

test("the length limit includes the equipment headings", async () => {
	propose.mockResolvedValue({ ...(await example()), report: "Deur 17: " + "x".repeat(995) });
	await start();
	await expect.element(page.getByText(/The suggestion is too long/)).toBeVisible();
	await expect.element(button("Apply")).not.toBeInTheDocument();
	await expect.element(report).toHaveValue("");
});

test("a manual edit during generation wins until explicitly replaced, time is only a hint", async () => {
	const request = Promise.withResolvers<unknown>();
	propose.mockReturnValue(request.promise);
	await start();
	await report.fill("My own report");
	request.resolve(await example());
	await expect.element(page.getByText(/No extra time has been added/)).toBeVisible();
	await expect.element(report).toHaveValue("My own report");
	await expect.element(report).toHaveFocus();
	await button("Replace report text").click();
	await expect.element(report).toHaveValue(applied);
	expect(save).not.toHaveBeenCalled();
});

test("only the current explanation contributes to optional forms and each future task opens separately", async () => {
	const proposal = await example();
	const second = "Rails nameten.";
	propose.mockResolvedValue({
		...proposal,
		report: applied,
		findings: [{ ...proposal.findings[0], unitId: "17" }],
		parts: [
			{ action: "used", candidateIds: ["4"], quantity: 2, unit: null, evidence: "two rollers" },
		],
		followUp: [...proposal.followUp, { unitId: "17", text: second, evidence: second }],
	});
	const ready = page.getByText("Forms ready");
	const { component, onfollowup } = await start(pilot);
	await expect.element(page.getByText(/No extra time has been added/)).toBeVisible();
	await expect.element(ready).toBeVisible();
	await button("Apply").click();
	await expect.element(report).toHaveValue(applied);
	await expect.element(ready).toBeVisible();
	await page
		.getByRole("button", { name: /Add follow-up work/ })
		.last()
		.click();
	expect(onfollowup).toHaveBeenCalledExactlyOnceWith({
		description: second,
		unitId: 17,
		request: { clientKey: expect.any(String), oncreated: expect.any(Function) },
	});
	// Cancelling or receiving a refusal sends no acknowledgement. A retry stays available.
	const retry = page.getByRole("button", { name: /Add follow-up work/ });
	expect(retry.elements()).toHaveLength(2);
	await retry.last().click();
	const { oncreated, clientKey } = onfollowup.mock.calls[1][0].request;
	expect(onfollowup.mock.calls[0][0].request.clientKey).toBe(clientKey);
	oncreated("ORD-17");
	await expect.element(page.getByText("Order created · ORD-17")).toBeVisible();
	expect(retry.elements()).toHaveLength(1);
	await expect.element(report).toHaveValue(applied);
	await expect.element(ready).toBeVisible();
	await retry.click();
	expect(onfollowup.mock.calls[2][0].description).toBe(follow);
	propose.mockResolvedValue({
		...proposal,
		report: applied,
		findings: [{ ...proposal.findings[0], unitId: "17" }],
		parts: [
			{ action: "used", candidateIds: ["4"], quantity: 2, unit: null, evidence: "two rollers" },
		],
		followUp: [
			{ unitId: "17", text: second, evidence: second },
			{ unitId: "18", text: follow, evidence: follow },
		],
	});
	await page.getByText("View explanation").click();
	await input.fill("Corrected");
	await expect.element(ready).not.toBeInTheDocument();
	await suggest.click();
	await expect.element(ready).toBeVisible();
	// A late answer from the old explanation must not consume the new one's task.
	onfollowup.mock.calls[2][0].request.oncreated("ORD-18");
	await expect.element(page.getByText("Order created · ORD-17")).toBeVisible();
	await expect.element(page.getByText("Order created · ORD-18")).toBeVisible();
	expect(retry.elements()).toHaveLength(1);
	await retry.click();
	expect(onfollowup.mock.calls[3][0].unitId).toBe(18);
	expect(onfollowup.mock.calls[3][0].request.clientKey).not.toBe(
		onfollowup.mock.calls[2][0].request.clientKey,
	);
	await component.rerender({ assistance: { engineerId: 7 } });
	await expect.element(ready).not.toBeInTheDocument();
	await expect.element(report).toHaveValue(applied);
	expect(save).not.toHaveBeenCalled();
});

test("distinct part choices can share evidence even without proposed report wording", async () => {
	const part = {
		action: "used",
		candidateIds: ["4"],
		quantity: 2,
		unit: null,
		evidence: "two rollers and seals",
	};
	propose.mockResolvedValue({
		kind: "draft",
		work: [],
		followUp: [],
		findings: [],
		times: [],
		parts: [part, { ...part }, { ...part, candidateIds: ["7"] }],
	});
	const { component } = await start();
	await expect.element(page.getByText("2 material suggestions")).toBeVisible();
	await expect.element(page.getByText("Review the suggested parts under Materials.")).toBeVisible();
	await expect.element(button("Apply")).not.toBeInTheDocument();
	await button("Discard suggestion").click();
	await expect.element(page.getByText("0 material suggestions")).toBeVisible();
	await suggest.click();
	await expect.element(page.getByText("2 material suggestions")).toBeVisible();
	await component.rerender({ orderId: 18 });
	await expect.element(page.getByText("0 material suggestions")).toBeVisible();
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

const evidence = {
	problem: "Door sticks\nAt the lower edge",
	materials: ["Rollers · 2 pcs", "Seal · 1 m"],
	findings: [{ text: "D-17 · 1 rejected · Lower seal · Not repaired.", rejected: true }],
	incomplete: ["D-19"],
	advice: ["D-17 · Replace seal next visit."],
};
const make = button("Create report");

test("a local outline by itself is outside the manual baseline", async () => {
	prepare.mockResolvedValue(evidence);
	render(Harness, { assistance: pilot, onfollowup: vi.fn() });
	await report.fill("Replaced rollers.");
	await make.click();
	await button("Apply").click();
	await publish.click();
	expect(save).toHaveBeenCalledOnce();
	expect(record).not.toHaveBeenCalled();
});

test.each([
	{ edit: "none", mode: "assisted" },
	{ edit: "before", mode: "edited" },
	{ edit: "after", mode: "edited" },
])(
	"applying a local outline with edits $edit formatting counts as $mode",
	async ({ edit, mode }) => {
		prepare.mockResolvedValue(evidence);
		propose.mockResolvedValue(wording);
		await start(pilot);
		await button("Apply").click();
		if (edit === "before") await report.fill("Corrected wording.");
		await make.click();
		await button("Apply").click();
		await expect.element(report).toHaveValue(expect.stringContaining("Work done"));
		if (edit === "after") await report.fill("Edited outline.");
		await publish.click();
		expect(record).toHaveBeenLastCalledWith({
			...visit,
			event: "saved",
			mode,
			seconds: expect.any(Number),
		});
	},
);

test("a local outline keeps the original wording, rejection and advice, with only confirmed quantities", async () => {
	prepare.mockResolvedValue(evidence);
	render(Harness, { assistance: { engineerId: 7 }, onfollowup: vi.fn() });
	await expect.element(heading).not.toBeInTheDocument();
	await make.click();
	expect(prepare).toHaveBeenCalledWith({ id: 17, customerId: 2, owner: "crew" });
	await expect.element(button("Apply")).toBeDisabled();
	await expect.element(page.getByText(/Describe what you did/)).toBeVisible();
	const work = "Greased the rails. Did not replace the seal.";
	await report.fill(work);
	await make.click();
	await page.getByRole("checkbox", { name: "Rollers · 2 pcs" }).click();
	await expect.element(report).toHaveValue(work);
	await button("Apply").click();
	const approved = [
		"Reported issue",
		evidence.problem,
		"",
		"Work done",
		work,
		"",
		"Materials used",
		"Rollers · 2 pcs",
		"",
		"Completed checks",
		evidence.findings[0].text,
		"",
		"Advice",
		...evidence.advice,
	].join("\n");
	await expect.element(report).toHaveValue(approved);
	expect(save).not.toHaveBeenCalled();
	expect(propose).not.toHaveBeenCalled();
	expect(record).not.toHaveBeenCalled();
	prepare.mockResolvedValue({ ...evidence, materials: ["Rollers · 3 pcs"] });
	await expect.element(make).not.toBeInTheDocument();
	await expect.element(report).toHaveValue(approved);
	await report.fill("Melding\nD-17\n\nWerkzaamheden\nNiet vervangen.");
	await expect.element(make).not.toBeInTheDocument();
	await report.fill("Only my own changes.");
	await expect.element(make).toBeEnabled();
});

test("a late report preview cannot replace an edit or silently truncate a long report", async () => {
	const request = Promise.withResolvers<unknown>();
	prepare.mockReturnValueOnce(request.promise).mockResolvedValue(evidence);
	render(Harness, { assistance: { engineerId: 7 }, onfollowup: vi.fn() });
	await make.click();
	const typed = "a".repeat(995);
	await report.fill(typed);
	request.resolve(evidence);
	await expect.element(make).toBeEnabled();
	await make.click();
	await expect.element(page.getByText(/The suggestion is too long/)).toBeVisible();
	await expect.element(report).toHaveValue(typed);
	await expect.element(button("Apply")).not.toBeInTheDocument();
});

test("changed quantities require a fresh selection before application", async () => {
	prepare
		.mockResolvedValueOnce(evidence)
		.mockResolvedValue({ ...evidence, materials: ["Rollers · 3 pcs"] });
	render(Harness, { assistance: { engineerId: 7 }, onfollowup: vi.fn() });
	await report.fill("Replaced rollers.");
	await make.click();
	await page.getByRole("checkbox", { name: "Rollers · 2 pcs" }).click();
	await button("Apply").click();
	await expect.element(page.getByText(/The order changed/)).toBeVisible();
	await expect.element(report).toHaveValue("Replaced rollers.");
	const updated = page.getByRole("checkbox", { name: "Rollers · 3 pcs" });
	await expect.element(updated).not.toBeChecked();
	await updated.click();
	await button("Apply").click();
	await expect.element(report).toHaveValue(expect.stringContaining("Rollers · 3 pcs"));
	await expect.element(report).not.toHaveValue(expect.stringContaining("Rollers · 2 pcs"));
});

test("incomplete and deselected checks are flagged privately, long reports can be shortened", async () => {
	prepare.mockResolvedValue({ ...evidence, advice: ["D-17 · " + "x".repeat(1000)] });
	render(Harness, { assistance: { engineerId: 7 }, onfollowup: vi.fn() });
	await report.fill("Tested the door.");
	await make.click();
	await expect.element(page.getByText(/Incomplete checks are left out for D-19/)).toBeVisible();
	await expect.element(button("Apply")).not.toBeInTheDocument();
	await page.getByRole("checkbox", { name: /D-17 · x/ }).click();
	await page.getByRole("checkbox", { name: /D-17 · 1 rejected/ }).click();
	await expect.element(page.getByText(/You left a rejected check/)).toBeVisible();
	await button("Apply").click();
	await expect
		.element(report)
		.toHaveValue(
			["Reported issue", evidence.problem, "", "Work done", "Tested the door."].join("\n"),
		);
});
