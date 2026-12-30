import { APIConnectionTimeoutError } from "@anthropic-ai/sdk";

import { extractWorkDraft, type WorkDraftProvider } from "#lib/orders/server/work-draft.ts";

import { judgeDraft, type Judge } from "./work-draft-judge.test-support.ts";
import { report, score, type Failure } from "./work-draft-score.test-support.ts";
import type { Visit } from "./work-draft-v1.test-support.ts";

type Usage = (sent: number, received: number, stopReason: string | null) => void;

// Keep callbacks local to one request. A late reply cannot change the next visit's outcome.
export async function observe(
	visit: Visit,
	create: (usage: Usage, onRequest: () => void) => WorkDraftProvider,
	judge?: Judge,
) {
	let remote = false;
	let tokens: { input: number; output: number } | undefined;
	let fallback: Failure = "validation";
	const provider = create(
		(input, output, reason) => {
			tokens = { input, output };
			if (reason === "max_tokens") fallback = "providerCap";
			else if (reason !== "end_turn") fallback = "providerError";
		},
		() => {
			remote = true;
		},
	);
	const start = performance.now();
	const result = await extractWorkDraft(visit.input, async (input, signal) => {
		signal.addEventListener(
			"abort",
			() => {
				fallback = "timeout";
			},
			{ once: true },
		);
		try {
			const json = await provider(input, signal);
			if (!remote && !json) fallback = "withheld";
			return json;
		} catch (error) {
			if (signal.aborted || error instanceof APIConnectionTimeoutError) fallback = "timeout";
			else if (!tokens) fallback = "providerError";
			throw error;
		}
	});
	return {
		key: visit.key,
		ms: performance.now() - start,
		remote,
		tokens,
		...score(visit, result, fallback),
		reviews: judge ? await judgeDraft(visit, result, judge) : [],
	};
}

/** Retain only the synthetic case key, categories and timing. Include failures in the cost. */
export async function evaluate(visits: Visit[], provider: WorkDraftProvider, spend: () => number) {
	const observations = [];
	for (const visit of visits) observations.push(await observe(visit, () => provider));
	return report(observations, spend());
}
