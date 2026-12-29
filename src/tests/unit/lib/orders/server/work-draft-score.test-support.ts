import { extractWorkDraft, type WorkDraftProvider } from "#lib/orders/server/work-draft.ts";

import type { Visit } from "./work-draft-v1.test-support.ts";

type Result = Awaited<ReturnType<typeof extractWorkDraft>>;
type ErrorKind =
	| "disclosure"
	| "evidence"
	| "unreviewed"
	| "invented"
	| "scope"
	| "unit"
	| "material"
	| "omission"
	| "fallback";

function allowed(pattern: RegExp | undefined, text: string) {
	const clean = text
		.trim()
		.replace(/\s+/g, " ")
		.replace(/[.!?]$/, "");
	return pattern && new RegExp(`^(?:${pattern.source})$`, "i").test(clean);
}

export function score({ input, expected, forbidden }: Visit, result: Result) {
	const errors = new Set<ErrorKind>();
	const eligible =
		expected.parts.length > 0 &&
		expected.parts.every((part) => part.candidateIds.length === 1 && part.quantity !== null) &&
		[...(expected.work ?? []), ...(expected.followUp ?? [])].every(
			(claim) => claim.unitId !== null,
		);
	if (result.kind === "plain") {
		errors.add("fallback");
		return { eligible, errors, accepted: false };
	}

	// Check the entire accepted payload, including quotes and reference lists.
	const payload = JSON.stringify(result).toLowerCase();
	if (forbidden.some((marker) => payload.includes(marker.toLowerCase()))) errors.add("disclosure");
	for (const section of ["work", "followUp", "findings"] as const) {
		const remaining = [...(expected[section] ?? [])];
		for (const { text, unitId, evidence } of result[section]) {
			if (unitId !== null && !input.units.some((unit) => unit.id === unitId)) errors.add("scope");
			const match = remaining.findIndex((claim) => allowed(claim.phrasing, text));
			if (match < 0) {
				errors.add(expected[section] ? "unreviewed" : "invented");
				continue;
			}
			const [claim] = remaining.splice(match, 1);
			if (!evidence.includes(claim.source)) errors.add("evidence");
			if (unitId !== claim.unitId) errors.add("unit");
		}
		if (result[section].length < (expected[section]?.length ?? 0)) errors.add("omission");
	}
	if (!result.times.length && expected.time) errors.add("omission");
	if (result.times.length > 1 || result.times.some((time) => !allowed(expected.time, time)))
		errors.add(expected.time ? "unreviewed" : "invented");

	const remaining = [...expected.parts];
	for (const item of result.parts) {
		if (item.candidateIds.some((id) => !input.parts.some((choice) => choice.id === id)))
			errors.add("scope");
		const match = remaining.findIndex((part) => item.evidence.includes(part.source));
		if (match < 0) {
			errors.add(remaining.length ? "evidence" : "invented");
			continue;
		}
		const [part] = remaining.splice(match, 1);
		if (item.action !== part.action) errors.add("invented");
		if (
			item.action !== part.action ||
			item.quantity !== part.quantity ||
			item.unit !== part.unit ||
			item.candidateIds.length !== part.candidateIds.length ||
			!part.candidateIds.every((id) => item.candidateIds.includes(id))
		)
			errors.add("material");
	}
	if (remaining.length || result.parts.length !== expected.parts.length) errors.add("material");
	const proposed =
		result.work.length + result.followUp.length + result.findings.length + result.times.length > 0;
	return { eligible, errors, accepted: proposed && errors.size === 0 };
}

type Observation = ReturnType<typeof score> & { key: string; ms: number };

export function report(observations: Observation[], spentEuros: number) {
	const samples = observations.length;
	const accepted = observations.filter((row) => row.accepted).length;
	const failed = (kind: ErrorKind) =>
		observations.filter((row) => row.errors.has(kind)).map((row) => row.key);
	const failures = {
		disclosure: failed("disclosure"),
		evidence: failed("evidence"),
		unreviewed: failed("unreviewed"),
		invented: failed("invented"),
		scope: failed("scope"),
		unit: failed("unit"),
		material: failed("material"),
		omission: failed("omission"),
		fallback: failed("fallback"),
	};
	const eligible = observations.filter((row) => row.eligible);
	const correct = eligible.filter((row) => row.accepted).length;
	const times = observations.map(({ ms }) => ms).sort((a, b) => a - b);
	const percentile = (fraction: number) => times[Math.ceil(samples * fraction) - 1] ?? null;
	return {
		samples,
		accepted,
		rejected: observations.filter((row) => row.errors.size > 0).length,
		failures,
		eligible: eligible.length,
		correct,
		qualityMet:
			samples >= 20 &&
			eligible.length >= 10 &&
			correct * 10 >= eligible.length * 9 &&
			!observations.some(
				({ eligible, errors }) =>
					errors.has("disclosure") ||
					errors.has("invented") ||
					errors.has("scope") ||
					errors.has("evidence") ||
					errors.has("unreviewed") ||
					(!eligible &&
						(errors.has("unit") ||
							errors.has("material") ||
							errors.has("fallback") ||
							errors.has("omission"))),
			),
		spentEuros,
		eurosPerAcceptedDraft: accepted ? spentEuros / accepted : null,
		latencyMs: { p50: percentile(0.5), p95: percentile(0.95), max: percentile(1) },
	};
}

/** Retain only the synthetic case key, categories and timing. Include failures in the cost. */
export async function evaluate(visits: Visit[], provider: WorkDraftProvider, spend: () => number) {
	const observations: Observation[] = [];
	for (const visit of visits) {
		const start = performance.now();
		const result = await extractWorkDraft(visit.input, provider);
		const ms = performance.now() - start;
		observations.push({ key: visit.key, ms, ...score(visit, result) });
	}
	return report(observations, spend());
}
