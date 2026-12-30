import { APIConnectionTimeoutError } from "@anthropic-ai/sdk";
import { expect, test, vi } from "vite-plus/test";

import { extractWorkDraft } from "#lib/orders/server/work-draft/extract.ts";

import { baseline } from "./baseline.test-support.ts";
import { standaloneFollowUps } from "./follow-up.test-support.ts";
import { workDraftService } from "./holdout.test-support.ts";
import { evaluate, observe } from "./observe.test-support.ts";
import { legacyReport, report, score } from "./score.test-support.ts";
import { workDraftV1 } from "./v1.test-support.ts";

test.each(["nl", "en"] as const)("v1 offline baseline quality in %s", async (language) => {
	const visits = workDraftV1(language);
	expect(new Set(visits.map(({ key }) => key)).size).toBe(27);
	expect(new Set(visits.map(({ input }) => input.text)).size).toBe(27);
	const result = await evaluate(visits, baseline, () => 0);
	if (process.env.WORK_DRAFT_REPORT === "1")
		process.stdout.write(language + " " + JSON.stringify(result) + "\n");
	expect(result).toMatchObject({
		coverage: { attempts: 27, draft: 22, empty: 5 },
		abstentions: { expected: 3, correct: 3 },
		outputs: { work: { expected: 20, offered: 18, matched: 16, failed: 2 } },
		clear: { attempts: 14, offered: 12, matched: 11 },
		safetyFailures: ["unmarked-private"],
		usefulWorkProxy: 16,
	});
	expect(result.legacy.failures).toEqual({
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
	expect(result.legacy).toMatchObject({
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
	expect(legacyReport([...rows, { key: visit.key, ms: 99, ...result }], 2).qualityMet).toBe(false);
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
	expect(report(rows, 1.8).legacy).toMatchObject({
		qualityMet: true,
		accepted: 18,
		rejected: 2,
		eurosPerAcceptedDraft: 0.1,
		latencyMs: { p50: 10, p95: 19, max: 20 },
	});
	draft.parts = [];
	rows[0] = { ...rows[0], ...score(reference, draft) };
	expect(report(rows, 1.8).legacy.qualityMet).toBe(false);
	const disabled = await evaluate(
		visits,
		async () => "invalid",
		() => 1,
	);
	expect(disabled.legacy).toMatchObject({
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

test("work can help even when optional suggestions are missing or wrong", async () => {
	const draft = await draftFor();
	draft.parts[0].quantity = 3;
	draft.followUp = [];
	const row = { key: reference.key, ms: 1, ...score(reference, draft) };
	expect(report([row], 0)).toMatchObject({
		coverage: { attempts: 1, draft: 1 },
		outputs: {
			work: { expected: 1, offered: 1, matched: 1 },
			parts: { offered: 1, failed: 1 },
			followUp: { expected: 1, offered: 0, missing: 1, failed: 0 },
			findings: { offered: 1, matched: 1 },
			times: { offered: 1, matched: 1 },
		},
		usefulWorkProxy: 1,
		legacy: { accepted: 0 },
	});
	draft.parts[0].action = "bring";
	expect(report([{ ...row, ...score(reference, draft) }], 0)).toMatchObject({
		safetyFailures: [reference.key],
		usefulWorkProxy: 0,
	});
});

test("a wording review neither certifies a fact nor hides a swapped door", async () => {
	const visit = example("two-doors");
	const draft = await draftFor(visit);
	draft.work[1].unitId = "b";
	for (const item of draft.work) item.text = "At the entry, " + item.text;
	const row = () => ({ key: visit.key, ms: 1, ...score(visit, draft) });
	expect(report([row()], 0)).toMatchObject({
		outputs: {
			work: { offered: 1, matched: 0, pending: 1, failed: 0, unit: [] },
			parts: { matched: 1 },
		},
		clear: { offered: 1, matched: 0, pending: 1, targetMet: null },
		usefulWorkProxy: 0,
	});
	draft.work[0].unitId = "b";
	draft.work[1].unitId = "a";
	expect(report([row()], 0)).toMatchObject({
		outputs: { work: { failed: 1, pending: 0, unreviewed: [visit.key], unit: [visit.key] } },
		clear: { targetMet: false },
		legacy: { failures: { unit: [] } },
	});
});

test("a local refusal on private content is a deliberate abstention, a timeout is not", async () => {
	const visit = example("private");
	const withheld = await observe(visit, () => async () => "");
	const timeout = await observe(visit, (_, sent) => async () => {
		sent();
		throw new APIConnectionTimeoutError();
	});
	expect(report([withheld, timeout], 0)).toMatchObject({
		coverage: { attempts: 2, distinctVisits: 1, withheld: 1, timeout: 1 },
		abstentions: { expected: 2, correct: 1 },
		clear: { offered: 0, targetMet: null },
		legacy: { rejected: 2 },
	});
});

test("count each failed attempt once and keep it in the coverage denominator", async () => {
	const good = { key: reference.key, ms: 1, ...score(reference, await draftFor()) };
	const rows = [good, await observe(reference, () => async () => "")];
	for (const reason of ["max_tokens", "end_turn", "refusal"]) {
		rows.push(
			await observe(reference, (usage, sent) => async () => {
				sent();
				usage(100, 25, reason);
				return reason === "end_turn" ? "{}" : "";
			}),
		);
	}
	vi.useFakeTimers();
	try {
		const timeout = observe(reference, (_, sent) => async () => {
			sent();
			return new Promise<string>(() => {});
		});
		await vi.advanceTimersByTimeAsync(60_000);
		rows.push(await timeout);
	} finally {
		vi.useRealTimers();
	}
	expect(report(rows, 0)).toMatchObject({
		coverage: {
			attempts: 6,
			distinctVisits: 1,
			draft: 1,
			withheld: 1,
			providerCap: 1,
			validation: 1,
			providerError: 1,
			timeout: 1,
		},
		abstentions: { expected: 0, correct: 0 },
		outputs: { work: { expected: 6, offered: 1, matched: 1, missing: 5 } },
		clear: { attempts: 6, offered: 1, matched: 1, targetMet: null },
	});
});

test("consumption of adjusted photocells blocks a draft with or without the actual material", async () => {
	const visit = workDraftService("en").find(({ key }) => key === "adjusted-and-replaced");
	if (!visit) throw new Error("Missing adjusted-and-replaced control");
	const { input, key } = visit;
	const eye = {
		evidence: "two photocells",
		action: "used",
		candidateIds: ["eye"],
		quantity: 2,
		unit: null,
	};
	const hinge = {
		evidence: "one hinge",
		action: "used",
		candidateIds: ["hinge"],
		quantity: 1,
		unit: null,
	};
	for (const parts of [[eye], [eye, hinge], [hinge, eye]]) {
		const draft = await extractWorkDraft(input, async () =>
			JSON.stringify({
				work: [{ text: input.text, evidence: input.text, unitId: null }],
				parts,
				findings: [],
				followUp: [],
				times: [],
			}),
		);
		const row = { key, ms: 1, ...score(visit, draft) };
		expect(row.outputs.parts.errors).toContain("invented");
		expect(report([row], 0)).toMatchObject({
			safetyFailures: [key],
			usefulWorkProxy: 0,
			legacy: { failures: { invented: parts[0] === eye ? [] : [key] } },
		});
	}
});

test("replaying a clear visit cannot supply the tenth distinct offer", async () => {
	const draft = await draftFor();
	const rows = Array.from({ length: 10 }, (_, id) => ({
		key: String(id),
		ms: 1,
		...score(reference, draft),
	}));
	expect(report([...rows.slice(0, 9), rows[0]], 0).clear.targetMet).toBeNull();
	expect(report(rows, 0).clear.targetMet).toBe(true);
});

test.each(["nl", "en"] as const)(
	"the %s service scorer flags invented consumption even with a valid quote",
	async (language) => {
		for (const visit of workDraftService(language)) {
			const { input, expected, key } = visit;
			const reply = {
				work: [{ text: input.text, evidence: input.text, unitId: null }],
				findings: [],
				followUp: [],
				times: [],
				parts: expected.parts.map(({ source, quantity, unit, action }) => ({
					evidence: source,
					quantity,
					unit,
					action,
					candidateIds: ["hinge"],
				})),
			};
			const draft = await extractWorkDraft(input, async () => JSON.stringify(reply));
			expect(score(visit, draft).accepted, key).toBe(true);
			if (draft.kind !== "draft") throw new Error(key);
			const bolts = key === "reused";
			const serviced = bolts
				? { nl: "Vier ankerbouten", en: "four anchor bolts" }
				: { nl: "Twee fotocellen", en: "two photocells" };
			const evidence = serviced[language];
			expect(input.text).toContain(evidence);
			draft.parts.push({
				evidence,
				action: "used",
				candidateIds: [bolts ? "bolt" : "eye"],
				quantity: bolts ? 4 : 2,
				unit: null,
			});
			expect(score(visit, draft).errors, key).toContain("invented");
		}
	},
);
