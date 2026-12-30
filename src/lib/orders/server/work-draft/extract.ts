import * as v from "valibot";

import { quantity } from "#lib/schema.ts";

export const workDraftTimeoutMs = 12_000;
export const workDraftTextLimit = 2000;
export const workDraftCandidateLimit = 20;
export const workDraftLabelLimit = 160;
export const workDraftUnitLimit = 32;

const fragment = (max: number) => v.pipe(v.string(), v.maxLength(max), v.regex(/\S/));
const id = fragment(64);
const candidate = { id, label: fragment(workDraftLabelLimit) };
const measure = fragment(workDraftUnitLimit);

// Project onto these fields even if a caller passes a whole database row.
const request = v.object({
	text: fragment(workDraftTextLimit),
	language: v.picklist(["nl", "en"]),
	units: v.pipe(v.array(v.object(candidate)), v.maxLength(workDraftCandidateLimit)),
	parts: v.pipe(
		v.array(v.object({ ...candidate, unit: measure, whole: v.boolean() })),
		v.maxLength(workDraftCandidateLimit),
	),
});

export type WorkDraftInput = v.InferOutput<typeof request>;
export type WorkDraftProvider = (input: WorkDraftInput, signal: AbortSignal) => Promise<string>;

const evidence = fragment(workDraftTextLimit);
const suggestions = v.pipe(
	v.array(v.strictObject({ text: fragment(1000), evidence, unitId: v.nullable(id) })),
	v.maxLength(20),
);
const part = v.strictObject({
	evidence,
	candidateIds: v.pipe(v.array(id), v.nonEmpty(), v.maxLength(workDraftCandidateLimit)),
	action: v.picklist(["used", "bring"]),
	quantity: v.nullable(quantity({ above: true })),
	unit: v.nullable(measure),
});
const response = v.strictObject({
	work: suggestions,
	followUp: suggestions,
	findings: suggestions,
	parts: v.pipe(v.array(part), v.maxLength(20)),
	times: v.pipe(v.array(evidence), v.maxLength(20)),
});

type Draft = v.InferOutput<typeof response>;

// Evidence must start and finish on token boundaries in the original explanation, even
// when a part is quoted inside an already shortened work suggestion.
function quoted(text: string, evidence: string) {
	const start = text.indexOf(evidence);
	if (start < 0) return false;
	const end = start + evidence.length;
	return !/[\p{L}\d.,+-]$/u.test(text.slice(0, start)) && !/^[\p{L}\d]/u.test(text.slice(end));
}

const correction = /\b(sorry|nee|correctie|correction)\b/i;
const denial = /\b(no(?!\.)|not|cannot|never|geen|niet|nooit)\b|n['’]t\b/i;
const future =
	/\b(tomorrow|morgen|(?<!zoals het )moet(?:en)?|must|will|needs? to|next (?:time|visit|week)|volgende (?:keer|bezoek|week))\b/i;
const afterTesting = /^(?:after\b.*\btesting|na\b.*\btesten)$/i;
const observation =
	/^\s+(?:(?:I|we) could no longer (?:hear|see|feel)|there (?:was|were) no|(?:was|waren) er geen|(?:hoorde|zag|voelde) ik geen)\b/i;

// Inspect the surrounding clause too. A quote may have left out “didn't” or “next time”.
function contradicted(text: string, evidence: string, done: boolean) {
	const start = text.indexOf(evidence);
	// “Next time, replace X and Y” qualifies both actions, but a later clause
	// (“replaced X, Y next time”) need not qualify an earlier one.
	const before = text
		.slice(0, start)
		.split(/[;.!?\n]|\b(?:maar|but)\b/i)
		.at(-1);
	let after = text.slice(start + evidence.length).split(/[,;.!?\n]|\b(?:maar|but|en|and)\b/i)[0];
	// In “after testing I could no longer hear …” only the observation is negative.
	// Keep checking the quote itself and any other denial or plan around it.
	if (done && afterTesting.test(evidence)) after = after.replace(observation, " ");
	const clause = before + evidence + (/[,;.!?]$/.test(evidence) ? "" : after);
	return denial.test(clause) || (done && future.test(clause));
}

/** The part quote starts with the final count and includes what was counted. A catalogue
 * unit alone never establishes whether the engineer meant pieces, boxes or metres. */
function statedAmount(
	{ evidence, quantity, unit }: Draft["parts"][number],
	{ language, text }: WorkDraftInput,
) {
	if (quantity === null) return unit === null;
	const mentions = text.split(evidence).slice(1);
	if (
		correction.test(evidence) ||
		mentions.some((rest) => correction.test(rest.split(/[;.!?\n]/)[0]))
	)
		return false;
	const [count, noun] = evidence.toLowerCase().split(/\s+/);
	if (!noun || /\b(box(?:es)?|doos|dozen|packs?|pakken)\b/i.test(evidence)) return false;
	const words =
		language === "nl"
			? ["een", "twee", "drie", "vier", "vijf", "zes", "zeven", "acht", "negen", "tien"]
			: ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
	const numeric = /^(\d+(?:[.,]\d{1,2})?)([a-z]*)$/.exec(count);
	const number = numeric
		? Number(numeric[1].replace(",", "."))
		: words.indexOf(count.replaceAll("é", "e").replace(/^(a|an)$/, "one")) + 1;
	if (number !== quantity || words.includes(noun) || /^\d/.test(noun)) return false;
	const suffix = numeric?.[2];
	if (suffix && suffix !== "x") return suffix === unit;
	return unit === null || noun === unit;
}

function supported(input: WorkDraftInput, draft: Draft) {
	const { work, followUp, findings, parts, times } = draft;
	for (const item of [...work, ...followUp, ...findings]) {
		if (!quoted(input.text, item.evidence)) return false;
		if (item.unitId === null) continue;
		const match = input.units.find((unit) => unit.id === item.unitId);
		if (!match) return false;
		if (input.units.some((unit) => unit.id !== match.id && unit.label === match.label))
			item.unitId = null;
	}
	if (!times.every((quote) => quoted(input.text, quote))) return false;
	for (const { evidence, text } of findings) {
		if (contradicted(input.text, evidence, false) && !(denial.test(evidence) && denial.test(text)))
			return false;
	}
	if (followUp.some((next) => contradicted(input.text, next.evidence, false))) return false;
	for (const done of work) {
		if (contradicted(input.text, done.evidence, true)) return false;
		if (
			followUp.some(
				(next) => next.evidence.includes(done.evidence) || done.evidence.includes(next.evidence),
			)
		)
			return false;
	}

	for (const part of parts) {
		const { evidence, candidateIds, action, quantity, unit } = part;
		const source = action === "used" ? work : followUp;
		if (!source.some((item) => quoted(item.evidence, evidence))) return false;
		if (!quoted(input.text, evidence) || !statedAmount(part, input)) return false;
		if (new Set(candidateIds).size !== candidateIds.length) return false;
		for (const id of candidateIds) {
			const match = input.parts.find((candidate) => candidate.id === id);
			if (!match || (unit !== null && match.unit !== unit)) return false;
			if (match.whole && quantity !== null && !Number.isInteger(quantity)) return false;
			if (
				input.parts.some((other) => other.label === match.label && !candidateIds.includes(other.id))
			)
				return false;
		}
	}
	return true;
}

/** Only the caller can enable a provider for the current engineer.
 * Keep the original text on every failure, without exposing errors or logging the payload. */
export async function extractWorkDraft(input: WorkDraftInput, provider?: WorkDraftProvider) {
	const plain = { kind: "plain", text: input.text } as const;
	if (!provider) return plain;
	const parsed = v.safeParse(request, input);
	if (!parsed.success) return plain;

	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<null>((resolve) => {
		timer = setTimeout(() => {
			controller.abort();
			resolve(null);
		}, workDraftTimeoutMs);
	});
	try {
		const json = await Promise.race([provider(parsed.output, controller.signal), timeout]);
		if (!json || json.length > 32_000) return plain;
		const result = v.safeParse(response, JSON.parse(json));
		if (!result.success || !supported(parsed.output, result.output)) return plain;
		return { kind: "draft" as const, ...result.output };
	} catch {
		return plain;
	} finally {
		clearTimeout(timer);
	}
}
