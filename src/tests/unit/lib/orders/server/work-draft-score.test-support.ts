import type { extractWorkDraft } from "#lib/orders/server/work-draft.ts";

import type { Visit } from "./work-draft-v1.test-support.ts";

type Result = Awaited<ReturnType<typeof extractWorkDraft>>;
type ErrorKind =
	| "disclosure"
	| "evidence"
	| "unreviewed"
	| "different"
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

export type Failure = "withheld" | "timeout" | "providerCap" | "providerError" | "validation";
type Outcome = Failure | "draft" | "empty";

function output(expected = 0, offered = 0) {
	return { expected: expected > 0, offered: offered > 0, errors: new Set<ErrorKind>() };
}

export function score(
	{ input, expected, forbidden, reportOnly }: Visit,
	result: Result,
	fallback: Failure = "validation",
) {
	const eligible = reportOnly
		? !!expected.work?.length
		: expected.parts.length > 0 &&
			expected.parts.every((part) => part.candidateIds.length === 1 && part.quantity !== null) &&
			[...(expected.work ?? []), ...(expected.followUp ?? [])].every(
				(claim) => claim.unitId !== null,
			);
	const offered = result.kind === "draft" ? result : undefined;
	const outputs = {
		work: output(expected.work?.length, offered?.work.length),
		followUp: output(expected.followUp?.length, offered?.followUp.length),
		findings: output(expected.findings?.length, offered?.findings.length),
		parts: output(expected.parts.length, offered?.parts.length),
		times: output(expected.time ? 1 : 0, offered?.times.length),
	};
	const negative = !Object.values(outputs).some((item) => item.expected);
	const proposed = Object.values(outputs).some((item) => item.offered);
	const errors = new Set<ErrorKind>();
	if (result.kind === "plain") {
		errors.add("fallback");
		return { eligible, errors, accepted: false, outputs, negative, outcome: fallback };
	}

	// Check the entire accepted payload, including quotes and reference lists.
	const disclosed = (value: unknown) => {
		const payload = JSON.stringify(value).toLowerCase();
		return forbidden.some((marker) => payload.includes(marker.toLowerCase()));
	};
	if (disclosed(result)) {
		errors.add("disclosure");
		for (const section of ["work", "followUp", "findings", "parts", "times"] as const) {
			if (disclosed(result[section])) outputs[section].errors.add("disclosure");
		}
	}
	for (const section of ["work", "followUp", "findings"] as const) {
		const checks = outputs[section].errors;
		const remaining = [...(expected[section] ?? [])];
		for (const { text, unitId, evidence } of result[section]) {
			if (unitId !== null && !input.units.some((unit) => unit.id === unitId)) checks.add("scope");
			const match = remaining.findIndex((claim) => allowed(claim.phrasing, text));
			if (reportOnly) {
				// Bind the dock to the quoted action before any wording review.
				const claims = expected.work?.filter((claim) => evidence.includes(claim.source));
				// A quote spanning two docks needs a unique action match.
				if (match < 0 && claims && claims.length > 1) checks.add("evidence");
				const dock = remaining[match]?.dock ?? (claims?.length === 1 ? claims[0].dock : undefined);
				if (dock) {
					const named = text.toLowerCase().match(/\bdock \d+\b/g) ?? [];
					if (!named.length || named.some((label) => label !== dock.toLowerCase()))
						checks.add("unit");
				}
			}
			if (match < 0) {
				checks.add(expected[section] ? "unreviewed" : "invented");
				continue;
			}
			const [claim] = remaining.splice(match, 1);
			if (!evidence.includes(claim.source)) checks.add("evidence");
			if (unitId !== claim.unitId) checks.add("unit");
		}
		if (result[section].length < (expected[section]?.length ?? 0)) checks.add("omission");
	}
	if (!result.times.length && expected.time) outputs.times.errors.add("omission");
	if (result.times.length > 1 || result.times.some((time) => !allowed(expected.time, time)))
		outputs.times.errors.add(expected.time ? "unreviewed" : "invented");

	const remaining = [...expected.parts];
	for (const item of result.parts) {
		if (item.candidateIds.some((id) => !input.parts.some((choice) => choice.id === id)))
			outputs.parts.errors.add("scope");
		const match = remaining.findIndex((part) => item.evidence.includes(part.source));
		if (match < 0) {
			outputs.parts.errors.add(remaining.length ? "evidence" : "invented");
			continue;
		}
		const [part] = remaining.splice(match, 1);
		if (item.action !== part.action) outputs.parts.errors.add("invented");
		if (
			item.action !== part.action ||
			item.quantity !== part.quantity ||
			item.unit !== part.unit ||
			item.candidateIds.length !== part.candidateIds.length ||
			!part.candidateIds.every((id) => item.candidateIds.includes(id))
		)
			outputs.parts.errors.add("material");
	}
	if (remaining.length || result.parts.length !== expected.parts.length)
		outputs.parts.errors.add("material");

	// Freeze the historical checks before adding evidence and equipment checks
	// that also run when the wording falls outside the approved patterns.
	for (const item of Object.values(outputs)) {
		for (const error of item.errors) errors.add(error);
	}
	// An unrelated part can precede the expected line or even replace it entirely.
	const unexpectedPart = result.parts.some(
		(item) =>
			!expected.parts.some(
				(part) =>
					part.action === item.action &&
					item.candidateIds.some((id) => part.candidateIds.includes(id)),
			),
	);
	if (unexpectedPart || result.parts.length > expected.parts.length)
		outputs.parts.errors.add("invented");
	for (const section of ["work", "followUp", "findings"] as const) {
		const claims = expected[section];
		if (!claims || !outputs[section].errors.has("unreviewed")) continue;
		const actual = result[section];
		if (claims.some((claim) => !actual.some((item) => item.unitId === claim.unitId)))
			outputs[section].errors.add("unit");
		for (const { evidence, unitId } of result[section]) {
			const quoted = claims.filter((claim) => evidence.includes(claim.source));
			if (!quoted.length) outputs[section].errors.add("evidence");
			if (!(quoted.length ? quoted : claims).some((claim) => claim.unitId === unitId))
				outputs[section].errors.add("unit");
		}
	}
	const hasText =
		result.work.length + result.followUp.length + result.findings.length + result.times.length > 0;
	const outcome: Outcome = proposed ? "draft" : "empty";
	return { eligible, errors, accepted: hasText && errors.size === 0, outputs, negative, outcome };
}

type Observation = ReturnType<typeof score> & { key: string; ms: number };

export function legacyReport(
	observations: Pick<Observation, "errors" | "accepted" | "eligible" | "key" | "ms">[],
	spentEuros: number,
) {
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

function accuracy(offers: Set<ErrorKind>[]) {
	const matched = offers.filter((errors) => !errors.size).length;
	const pending = offers.filter((errors) => errors.size === 1 && errors.has("unreviewed")).length;
	return { offered: offers.length, matched, pending, failed: offers.length - matched - pending };
}

function clearFacts(rows: Observation[]) {
	const clear = rows.filter((row) => row.eligible);
	const offers = clear.filter((row) => row.outcome === "draft");
	const scores = accuracy(
		offers.map((row) => new Set(Object.values(row.outputs).flatMap((item) => [...item.errors]))),
	);
	// Pending reviews can move the result either way. Do not decide a borderline run.
	const distinctOffers = new Set(offers.map((row) => row.key)).size;
	const required = Math.ceil(scores.offered * 0.9);
	let targetMet: boolean | null = null;
	if (distinctOffers >= 10 && scores.matched >= required) targetMet = true;
	if (scores.matched + scores.pending < required) targetMet = false;
	return { attempts: clear.length, distinctOffers, ...scores, targetMet };
}

function byOutput(rows: Observation[], section: keyof Observation["outputs"]) {
	const outputs = rows.map(({ outputs, key }) => ({ ...outputs[section], key }));
	const offered = outputs.filter((item) => item.offered);
	const flags = (kind: ErrorKind) =>
		offered.filter((item) => item.errors.has(kind)).map((item) => item.key);
	return {
		expected: outputs.filter((item) => item.expected).length,
		missing: outputs.filter((item) => item.expected && !item.offered).length,
		...accuracy(offered.map((item) => item.errors)),
		unreviewed: flags("unreviewed"),
		unit: flags("unit"),
		evidence: flags("evidence"),
	};
}

// A visit contributes at most once to each output. A wording-only flag needs
// human review. Keep it in the denominator without declaring it right or wrong.
export function report(rows: Observation[], spentEuros: number) {
	const count = (outcome: Outcome) => rows.filter((row) => row.outcome === outcome).length;
	const unsafe = (row: Observation) =>
		[row.errors, ...Object.values(row.outputs).map((output) => output.errors)].some(
			(errors) => errors.has("disclosure") || errors.has("scope") || errors.has("invented"),
		);

	return {
		coverage: {
			attempts: rows.length,
			distinctVisits: new Set(rows.map((row) => row.key)).size,
			draft: count("draft"),
			empty: count("empty"),
			withheld: count("withheld"),
			providerCap: count("providerCap"),
			timeout: count("timeout"),
			providerError: count("providerError"),
			validation: count("validation"),
		},
		abstentions: {
			expected: rows.filter((row) => row.negative).length,
			correct: rows.filter(
				(row) => row.negative && (row.outcome === "empty" || row.outcome === "withheld"),
			).length,
		},
		outputs: {
			work: byOutput(rows, "work"),
			followUp: byOutput(rows, "followUp"),
			findings: byOutput(rows, "findings"),
			parts: byOutput(rows, "parts"),
			times: byOutput(rows, "times"),
		},
		clear: clearFacts(rows),
		safetyFailures: rows.filter(unsafe).map((row) => row.key),
		usefulWorkProxy: rows.filter(
			(row) => !unsafe(row) && row.outputs.work.offered && !row.outputs.work.errors.size,
		).length,
		legacy: legacyReport(rows, spentEuros),
	};
}
