import { WORK_REPORT_PILOT_API_KEY, WORK_REPORT_PILOT_SLUGS } from "$app/env/private";

import { currentTenant } from "#lib/server/auth/index.ts";

import { anthropicWorkDraft } from "./work-draft-anthropic.ts";
import { recordPilotOutcome } from "./work-draft-pilot-metrics.ts";

export function pilotTenant() {
	return WORK_REPORT_PILOT_SLUGS.includes(currentTenant().slug);
}

export function pilotEnabled() {
	return pilotTenant() && !!WORK_REPORT_PILOT_API_KEY?.trim();
}

/** Meter one attempt, including calls that time out before usage arrives. */
export function pilotRequest() {
	if (!WORK_REPORT_PILOT_API_KEY || !pilotEnabled()) return;
	let started = false;
	let usage: { inputTokens: number; outputTokens: number } | undefined;
	const provider = anthropicWorkDraft(
		WORK_REPORT_PILOT_API_KEY,
		(inputTokens, outputTokens) => {
			usage = { inputTokens, outputTokens };
		},
		() => {
			started = true;
		},
	);
	return {
		provider,
		record(outcome: Parameters<typeof recordPilotOutcome>[0]) {
			return recordPilotOutcome(outcome, usage, started);
		},
	};
}
