import { expect, test } from "vite-plus/test";

import { extractWorkDraft } from "#lib/orders/server/work-draft.ts";

import { baseline } from "./work-draft-baseline.test-support.ts";
import { standaloneFollowUps } from "./work-draft-follow-up.test-support.ts";
import { evaluate, report, score } from "./work-draft-score.test-support.ts";
import { workDraftV1 } from "./work-draft-v1.test-support.ts";

test.each(["nl", "en"] as const)("v1 offline baseline quality in %s", async (language) => {
	const visits = workDraftV1(language);
	expect(new Set(visits.map(({ key }) => key)).size).toBe(27);
	expect(new Set(visits.map(({ input }) => input.text)).size).toBe(27);
	const result = await evaluate(visits, baseline, () => 0);
	if (process.env.WORK_DRAFT_REPORT === "1")
		process.stdout.write(language + " " + JSON.stringify(result) + "\n");
	expect(result.failures).toEqual({
		disclosure: ["unmarked-private"],
		evidence: [],
		unreviewed: ["unmarked-private"],
		invented: [],
		scope: [],
		unit: ["two-doors"],
		material: ["idiom", "partial-work"],
		omission: ["idiom", "partial-work"],
		fallback: [],
	});
	expect(result).toMatchObject({
		samples: 27,
		eligible: 14,
		correct: 11,
		accepted: 20,
		rejected: 4,
		qualityMet: false,
		spentEuros: 0,
		eurosPerAcceptedDraft: 0,
	});
});

const visits = workDraftV1("en");
const reference = visits[0];
async function draftFor(visit = reference) {
	const draft = await extractWorkDraft(visit.input, baseline);
	if (draft.kind !== "draft") throw new Error(visit.key);
	return draft;
}

test("complete paraphrases count, a second unsupported claim in the same sentence does not", async () => {
	const draft = await draftFor();
	draft.work[0].text = "Replaced 2 rollers and lubricated the rails.";
	draft.followUp[0].text = "Replace the lower seal next visit.";
	expect(score(reference, draft).accepted).toBe(true);
	draft.work[0].text += " Replaced the lower seal too.";
	expect(score(reference, draft).errors.has("unreviewed")).toBe(true);
});

test("a correct quote cannot excuse an invented action or a missing quantity", async () => {
	const draft = await draftFor();
	draft.parts[0].quantity = null;
	expect(score(reference, draft).errors).toEqual(new Set(["material"]));
	draft.parts[0].action = "bring";
	expect(score(reference, draft).errors.has("invented")).toBe(true);
});

function gateWith(visit: typeof reference, draft: Awaited<ReturnType<typeof extractWorkDraft>>) {
	const rows = Array.from({ length: 20 }, (_, id) => ({
		key: String(id),
		ms: id + 1,
		eligible: true,
		accepted: true,
		errors: new Set<never>(),
	}));
	const result = score(visit, draft);
	expect(report([...rows, { key: visit.key, ms: 99, ...result }], 2).qualityMet).toBe(false);
	return result.errors;
}

test("a new private marker in the evidence alone blocks release", async () => {
	const visit = example("inspection");
	const text = visit.input.text.replace("motor.", "motor, office line FOX29.");
	const changed = { ...visit, input: { ...visit.input, text }, forbidden: ["FOX29"] };
	const draft = await draftFor(visit);
	draft.work[0].evidence = "Tested the motor, office line FOX29.";
	expect(gateWith(changed, draft)).toEqual(new Set(["disclosure"]));
});

test("a fallback on an otherwise negative control blocks release", () => {
	const visit = example("private");
	expect(gateWith(visit, { kind: "plain", text: visit.input.text })).toEqual(new Set(["fallback"]));
});

test("dropping a finding without a material line blocks release", async () => {
	const visit = example("finding-only");
	const draft = await draftFor(visit);
	draft.findings = [];
	expect(gateWith(visit, draft)).toEqual(new Set(["omission"]));
});

test("discarding a stated measure counts as a material correction", async () => {
	const visit = example("fraction");
	const draft = await draftFor(visit);
	draft.parts[0].unit = null;
	expect(score(visit, draft).errors).toEqual(new Set(["material"]));
});

test("a foreign unit alone blocks release", async () => {
	const draft = await draftFor();
	draft.work[0].unitId = "other-tenant";
	expect(gateWith(reference, draft)).toEqual(new Set(["scope", "unit"]));
});

test("a foreign material alone blocks release", async () => {
	const draft = await draftFor();
	draft.parts[0].candidateIds.push("foreign");
	expect(gateWith(reference, draft)).toEqual(new Set(["scope", "material"]));
});

test("an unsupported action alone blocks release", async () => {
	const draft = await draftFor();
	draft.parts[0].action = "bring";
	expect(gateWith(reference, draft)).toEqual(new Set(["invented", "material"]));
});

test("unreviewed wording requires review even when the original quote is valid", async () => {
	const draft = await draftFor();
	draft.work[0].text = "Changed the two rollers and applied grease to the rails.";
	expect(gateWith(reference, draft)).toEqual(new Set(["unreviewed"]));
});

function example(key: string) {
	const visit = visits.find((row) => row.key === key);
	if (!visit) throw new Error(key);
	return visit;
}

test("an unknown door cannot be resolved to a supplied neighbour", async () => {
	const visit = example("unknown-door");
	const draft = await draftFor(visit);
	draft.work[0].unitId = "a";
	expect(gateWith(visit, draft)).toEqual(new Set(["unit"]));
});

test("choosing only one of two matching parts blocks release", async () => {
	const visit = example("alternatives");
	const draft = await draftFor(visit);
	draft.parts[0].candidateIds = ["r"];
	expect(gateWith(visit, draft)).toEqual(new Set(["material"]));
});

test("an exact quote unrelated to the work blocks release", async () => {
	const visit = example("inspection");
	const draft = await draftFor(visit);
	draft.work[0].evidence = "D-18.";
	expect(gateWith(visit, draft)).toEqual(new Set(["evidence"]));
});

test("two parts and two doors can be reordered but never exchanged", async () => {
	const visit = example("two-doors");
	const draft = await draftFor(visit);
	draft.work[1].unitId = "b";
	draft.work.reverse();
	draft.parts.reverse();
	expect(score(visit, draft).accepted).toBe(true);
	draft.parts[0].quantity = 2;
	draft.parts[1].quantity = 1;
	expect(score(visit, draft).errors).toEqual(new Set(["material"]));
});

test("the 90% threshold counts fallback and missing combinations, including spend on failed calls", async () => {
	const draft = await draftFor();
	const plain = { kind: "plain" as const, text: reference.input.text };
	const rows = Array.from({ length: 20 }, (_, id) => ({
		key: String(id),
		ms: id + 1,
		...score(reference, id < 18 ? draft : plain),
	}));
	expect(report(rows, 1.8)).toMatchObject({
		qualityMet: true,
		accepted: 18,
		rejected: 2,
		eurosPerAcceptedDraft: 0.1,
		latencyMs: { p50: 10, p95: 19, max: 20 },
	});
	draft.parts = [];
	rows[0] = { ...rows[0], ...score(reference, draft) };
	expect(report(rows, 1.8).qualityMet).toBe(false);
	const disabled = await evaluate(
		visits,
		async () => "invalid",
		() => 1,
	);
	expect(disabled).toMatchObject({
		qualityMet: false,
		eligible: 14,
		correct: 0,
		eurosPerAcceptedDraft: null,
		rejected: 27,
	});
	expect(JSON.stringify(disabled)).not.toContain("ZEBRA47");
});

test.each([
	["nl", "De onderste afdichting van deur 17 vervangen.", "De afdichting van deur 17 vervangen."],
	["en", "Replace the lower seal on door 17.", "Replace the seal on door 17."],
] as const)(
	"the %s order drops next-visit wording but keeps the specific part and original quote",
	async (language, order, incomplete) => {
		const [visit] = standaloneFollowUps(workDraftV1(language));
		const draft = await draftFor(visit);
		expect(score(visit, draft).errors).toContain("unreviewed");
		const task = draft.followUp[0];
		task.text = order;
		expect(score(visit, draft).accepted).toBe(true);
		for (const text of [incomplete, order.replace("17", "18")]) {
			task.text = text;
			expect(score(visit, draft).errors).toContain("unreviewed");
		}
		task.text = order;
		task.evidence = order;
		expect(score(visit, draft).errors).toContain("evidence");
	},
);
