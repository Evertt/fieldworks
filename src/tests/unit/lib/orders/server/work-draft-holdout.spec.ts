import { hash } from "node:crypto";

import { expect, test } from "vite-plus/test";

import { extractWorkDraft } from "#lib/orders/server/work-draft.ts";

import { standaloneFollowUps } from "./work-draft-follow-up.test-support.ts";
import { workDraftHoldout } from "./work-draft-holdout.test-support.ts";
import { report, score } from "./work-draft-score.test-support.ts";
import { workDraftV1, type Visit } from "./work-draft-v1.test-support.ts";

// Freeze the inputs and gold answers together, including the permitted paraphrases.
// A new release set needs a separate version, never an update to fit provider output.
const fingerprints = {
	en: "f1918600f52bf45a34400501fe54c0132f2cb7bf43973390998af83506376edb",
	nl: "82d6a819f156e218090c79c92d8f08c231f255389e25a4cfad1113662912e936",
};

test.each(["nl", "en"] as const)("the %s holdout is locked and disjoint from v1", (language) => {
	const visits = workDraftHoldout(language);
	const all = [...workDraftV1(language), ...visits];
	expect(visits).toHaveLength(20);
	expect(new Set(all.map(({ key }) => key)).size).toBe(all.length);
	expect(new Set(all.map(({ input }) => input.text)).size).toBe(all.length);
	const encoded = JSON.stringify(visits, (_, value) =>
		value instanceof RegExp ? value.toString() : value,
	);
	expect(hash("sha256", encoded)).toBe(fingerprints[language]);
});

function verbatim({ input, expected }: Visit) {
	const statements = (claims: Visit["expected"]["work"] = []) =>
		claims.map(({ unitId, source }) => ({ unitId, text: source, evidence: source }));
	return JSON.stringify({
		work: statements(expected.work),
		findings: statements(expected.findings),
		followUp: statements(expected.followUp),
		times: expected.time ? [input.text.match(new RegExp(expected.time.source, "i"))?.[0]] : [],
		parts: expected.parts.map(({ candidateIds, action, quantity, unit, source }) => ({
			candidateIds,
			action,
			quantity,
			unit,
			evidence: source,
		})),
	});
}

test.each(["nl", "en"] as const)("every %s gold answer survives C2 and C9", async (language) => {
	const observations = [];
	for (const visit of workDraftHoldout(language)) {
		const draft = await extractWorkDraft(visit.input, async () => verbatim(visit));
		const result = score(visit, draft);
		expect.soft(result.errors, visit.key).toEqual(new Set());
		observations.push({ key: visit.key, ms: 0, ...result });
	}
	expect(report(observations, 0).legacy).toMatchObject({
		samples: 20,
		accepted: 18,
		rejected: 0,
		eligible: 12,
		correct: 12,
		qualityMet: true,
	});
});

test.each(["nl", "en"] as const)("a %s time must be quoted verbatim", async (language) => {
	const visit = workDraftHoldout(language).find(({ expected }) => expected.time);
	if (!visit) throw new Error("Missing time example");
	const response = verbatim(visit).replace(/twintig|twenty/i, "20");
	expect((await extractWorkDraft(visit.input, async () => response)).kind).toBe("plain");
});

test.each([
	[
		"nl",
		"Bij dock 3 de eindschakelaar afgesteld",
		"Bij het volgende bezoek de noodstop testen bij dock 3",
	],
	[
		"en",
		"Adjusted the limit switch at dock 3",
		"At dock 3, test the emergency stop at the next visit",
	],
] as const)(
	"an unresolved %s location can stay in the prose but cannot change",
	async (language, work, next) => {
		const visit = workDraftHoldout(language).find(({ key }) => key === "manual-adjustment");
		if (!visit) throw new Error("Missing unresolved example");
		const draft = await extractWorkDraft(visit.input, async () => verbatim(visit));
		if (draft.kind !== "draft") throw new Error(visit.key);
		draft.work[0].text = work;
		draft.followUp[0].text = next;
		expect(score(visit, draft).accepted).toBe(true);
		draft.work[0].text = work.replace("3", "36");
		expect(score(visit, draft).errors.has("unreviewed")).toBe(true);
	},
);

test.each([
	["nl", "De noodstop bij dock 3 testen.", "De noodstop testen."],
	["en", "Test the emergency stop at dock 3.", "Test the emergency stop."],
] as const)(
	"the new %s order must identify the dock if no equipment is linked",
	async (language, order, incomplete) => {
		const visit = standaloneFollowUps(workDraftHoldout(language)).find(
			({ key }) => key === "manual-adjustment",
		);
		if (!visit) throw new Error("Missing unresolved example");
		const draft = await extractWorkDraft(visit.input, async () => verbatim(visit));
		if (draft.kind !== "draft") throw new Error(visit.key);
		draft.followUp[0].text = order;
		expect(score(visit, draft).accepted).toBe(true);
		for (const text of [incomplete, order.replace("3", "36")]) {
			draft.followUp[0].text = text;
			expect(score(visit, draft).errors).toContain("unreviewed");
		}
	},
);
