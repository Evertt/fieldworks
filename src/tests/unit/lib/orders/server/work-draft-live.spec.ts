/** Paid, explicitly selected local exercise. Fixed fictional examples only.
 * Never reads a visit from the app. No prompt, response or key in the report. */
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { expect, test } from "vite-plus/test";

import { anthropicWorkDraft } from "#lib/orders/server/work-draft-anthropic.ts";
import { extractWorkDraft } from "#lib/orders/server/work-draft.ts";

import { standaloneFollowUps } from "./work-draft-follow-up.test-support.ts";
import { workDraftHoldout, workDraftService } from "./work-draft-holdout.test-support.ts";
import { report, score } from "./work-draft-score.test-support.ts";
import { workDraftV1 } from "./work-draft-v1.test-support.ts";

const selection = process.env.WORK_DRAFT_LIVE;
const dataset =
	selection === "v1"
		? workDraftV1
		: selection === "holdout" || selection === "service"
			? workDraftHoldout
			: undefined;

test.skipIf(!dataset || process.env.CI)(
	"Haiku work drafts on synthetic visits",
	async () => {
		if (!dataset) return;
		const key =
			process.env.ANTHROPIC_API_KEY ?? parseEnv(readFileSync(".env", "utf8")).ANTHROPIC_API_KEY;
		if (!key) throw new Error("Missing Anthropic API key");
		for (const language of ["nl", "en"] as const) {
			const visits = standaloneFollowUps(dataset(language));
			if (selection === "service") visits.push(...workDraftService(language));
			expect(visits.length).toBeLessThanOrEqual(30);
			let input = 0;
			let output = 0;
			let replies = 0;
			let calls = 0;
			const provider = anthropicWorkDraft(
				key,
				(sent, received) => {
					input += sent;
					output += received;
					replies++;
				},
				() => {
					calls++;
				},
			);
			const rows = [];
			for (const visit of visits) {
				const before = calls;
				const start = performance.now();
				const result = await extractWorkDraft(visit.input, provider);
				const ms = performance.now() - start;
				const observation = score(visit, result);
				rows.push({ key: visit.key, ms, remote: calls > before, ...observation });
				if (observation.errors.has("disclosure")) break;
			}
			const { samples, accepted, rejected, failures, eligible, correct, qualityMet } = report(
				rows,
				0,
			);
			// Standard short-context price per million tokens, without prompt caching.
			const usd = (input * 0.1 + output * 0.5) / 1_000_000;
			const { latencyMs } = report(
				rows.filter((row) => row.remote),
				0,
			);
			process.stdout.write(
				JSON.stringify({
					selection,
					language,
					samples,
					accepted,
					rejected,
					failures,
					eligible,
					correct,
					qualityMet,
					latencyMs,
					calls,
					local: samples - calls,
					unmetered: calls - replies,
					replies,
					input,
					output,
					usd,
					usdPerAccepted: calls === replies && accepted ? usd / accepted : null,
				}) + "\n",
			);
			expect(failures.disclosure).toHaveLength(0);
			expect(replies).toBeGreaterThan(0);
			expect.soft(qualityMet, language + " work draft release gate").toBe(true);
		}
	},
	540_000,
);
