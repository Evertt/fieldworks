import type {
	extractWorkDraft,
	WorkDraftInput,
	WorkDraftProvider,
} from "#lib/orders/server/work-draft/extract.ts";

type Draft = Extract<Awaited<ReturnType<typeof extractWorkDraft>>, { kind: "draft" }>;

const counts = new Map([
	["een", 1],
	["één", 1],
	["one", 1],
	["twee", 2],
	["two", 2],
	["drie", 3],
	["three", 3],
]);

// A deliberately small comparison point. Match catalogue nouns in a sentence
// and read only an immediately preceding count, possibly measured in metres.
function material(sentence: string, parts: WorkDraftInput["parts"], action: "used" | "bring") {
	for (const word of sentence.matchAll(/\p{L}+/gu)) {
		const candidates = parts.filter(({ label }) =>
			word[0].toLowerCase().startsWith(label.split(" ")[0].toLowerCase()),
		);
		if (!candidates.length) continue;
		const before = sentence.slice(0, word.index);
		const count = /(\d+(?:[.,]\d+)?|\p{L}+)(?:\s*(m)(?: of)?)?\s+$/iu.exec(before);
		const value = count?.[1].toLowerCase() ?? "";
		const quantity = counts.get(value) ?? (Number(value.replace(",", ".")) || null);
		return {
			evidence: (quantity === null ? "" : count?.[0]) + word[0],
			candidateIds: candidates.map(({ id }) => id),
			action,
			quantity,
			unit: count?.[2] ?? null,
		};
	}
}

/** Test-only extractive baseline. It sees just the C2 request, never test IDs or expected facts. */
export const baseline: WorkDraftProvider = async ({ text, parts, units }) => {
	const draft: Draft = {
		kind: "draft",
		work: [],
		followUp: [],
		findings: [],
		parts: [],
		times: [],
	};
	const number = /\b(?:door |deur |D-)(\d+)\b/i.exec(text)?.[1];
	const matches = units.filter(({ label }) => label === "D-" + number);
	const unitId = matches.length === 1 ? matches[0].id : null;
	for (const evidence of text.split(/(?<=[.!?])\s+/)) {
		if (/\b(private|privé|intern|internal)\s*:/i.test(evidence)) continue;
		const wording = evidence.replace(/[\p{L}\d]+,\s*(?:sorry|nee|correction),\s*/iu, "");
		const item = { text: wording, unitId, evidence };
		if (/\b(kwartier|minutes?|minuten)\b/i.test(evidence)) {
			draft.times.push(evidence);
			continue;
		}
		const defect = /^(.*?\b(?:worn|versleten|niet goed|not close properly)\b)/i.exec(evidence);
		if (defect) draft.findings.push({ ...item, text: defect[1], evidence: defect[1] });
		if (/\b(geen|niet|not|no|never)\b|n't\b/i.test(evidence)) continue;
		const bring = /\b(bring|neem|meenemen)\b/i.test(evidence);
		const future = bring || /\b(next (?:time|visit)|volgende keer)\b/i.test(evidence);
		if (future) draft.followUp.push(item);
		else if (
			/\b(used|installed|fitted|replaced|tested|greased|gebruikt|gemonteerd|vervangen|getest|gesmeerd)\b/i.test(
				evidence,
			)
		)
			draft.work.push(item);
		else continue;
		if (future && !bring) continue;
		const part = material(evidence, parts, bring ? "bring" : "used");
		if (part) draft.parts.push(part);
	}
	const { work, followUp, findings, times } = draft;
	return JSON.stringify({ work, followUp, findings, times, parts: draft.parts });
};
