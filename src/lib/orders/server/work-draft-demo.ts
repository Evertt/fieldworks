import {
	ANTHROPIC_API_KEY,
	DATABASE_URL,
	DEMO_SIGN_IN,
	ORIGIN,
	WORK_DRAFT_HAIKU_DEMO,
} from "$app/env/private";

import { demoOrganizations } from "#lib/server/db/demo.ts";

import { anthropicWorkDraft } from "./work-draft-anthropic.ts";
import type { WorkDraftProvider } from "./work-draft.ts";

let demo: WorkDraftProvider | undefined;

/** Local synthetic visits only. The caller also checks the tenant allowlist,
 * the engineer's assignment and the per-minute limits. */
export function demoWorkDraft(organizationId: string) {
	if (
		!WORK_DRAFT_HAIKU_DEMO ||
		!DEMO_SIGN_IN ||
		organizationId !== demoOrganizations.shltr.id ||
		!DATABASE_URL?.startsWith("file:") ||
		!ORIGIN ||
		!/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(ORIGIN) ||
		!ANTHROPIC_API_KEY?.trim()
	)
		return;
	if (!demo) {
		const generate = anthropicWorkDraft(ANTHROPIC_API_KEY, (inputTokens, outputTokens) => {
			console.info("Work draft demo", { inputTokens, outputTokens });
		});
		// Count attempts, including timeouts for which usage might never arrive.
		let remaining = 60;
		demo = (input, signal) => (remaining-- > 0 ? generate(input, signal) : Promise.resolve(""));
	}
	return demo;
}
