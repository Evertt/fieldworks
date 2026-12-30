import { WORK_REPORT_PILOT_API_KEY, WORK_REPORT_PILOT_SLUGS } from "$app/env/private";

import { getLocale } from "#lib/paraglide/runtime.js";
import { currentTenant } from "#lib/server/auth/index.ts";

import { anthropicWorkDraft, visibleWorkText } from "./work-draft-anthropic.ts";
import { recordPilotOutcome } from "./work-draft-pilot-metrics.ts";
import { extractWorkDraft } from "./work-draft.ts";

export function pilotTenant() {
	return WORK_REPORT_PILOT_SLUGS.includes(currentTenant().slug);
}

export function pilotEnabled() {
	return pilotTenant() && !!WORK_REPORT_PILOT_API_KEY?.trim();
}

// No equipment or material reads. Only release the report if the same visit is still editable.
export async function proposePilotReport(text: string, checkVisit: () => Promise<void>) {
	const plain = { kind: "plain", text } as const;
	if (!WORK_REPORT_PILOT_API_KEY || !pilotEnabled()) return plain;
	if (!visibleWorkText(text)) {
		await recordPilotOutcome("withheld");
		return plain;
	}
	let started = false;
	let usage: { inputTokens: number; outputTokens: number } | undefined;
	let outcome: Parameters<typeof recordPilotOutcome>[0] = "failed";
	try {
		const generate = anthropicWorkDraft(
			WORK_REPORT_PILOT_API_KEY,
			(inputTokens, outputTokens) => {
				usage = { inputTokens, outputTokens };
			},
			() => {
				started = true;
			},
			"report",
		);
		const result = await extractWorkDraft(
			{ language: getLocale(), text, units: [], parts: [] },
			generate,
		);
		outcome = "discarded";
		await checkVisit();
		if (!pilotEnabled()) return plain;
		outcome = "failed";
		if (result.kind !== "draft" || !result.work.length) return plain;
		const report = result.work.map((item) => item.text.trim()).join("\n");
		outcome = "offered";
		return { ...result, report };
	} finally {
		await recordPilotOutcome(outcome, usage, started);
	}
}
