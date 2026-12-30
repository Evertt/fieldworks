/** Paid, explicitly selected local exercise. Fixed fictional examples only.
 * Never reads a visit from the app. No prompt, response or key in the report. */
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { expect, test } from "vite-plus/test";

import { anthropicWorkDraft } from "#lib/orders/server/work-draft-anthropic.ts";

import { standaloneFollowUps } from "./work-draft-follow-up.test-support.ts";
import { workDraftHoldout, workDraftService } from "./work-draft-holdout.test-support.ts";
import { judgedReport, reportVisit, sonnetJudge } from "./work-draft-judge.test-support.ts";
import { observe } from "./work-draft-observe.test-support.ts";
import { legacyReport, report } from "./work-draft-score.test-support.ts";
import { workDraftV1 } from "./work-draft-v1.test-support.ts";

const selection = process.env.WORK_DRAFT_LIVE;
const pilot = selection === "report";
const service = pilot || selection === "service";
const dataset =
	selection === "v1"
		? workDraftV1
		: selection === "holdout" || service
			? workDraftHoldout
			: undefined;

test.skipIf(!dataset || process.env.CI)(
	"Haiku work drafts on synthetic visits",
	async () => {
		if (!dataset) return;
		const key =
			process.env.ANTHROPIC_API_KEY ?? parseEnv(readFileSync(".env", "utf8")).ANTHROPIC_API_KEY;
		if (!key) throw new Error("Missing Anthropic API key");
		const judge =
			service && process.env.WORK_DRAFT_JUDGE === "sonnet" ? sonnetJudge(key) : undefined;
		for (const language of ["nl", "en"] as const) {
			const visits = standaloneFollowUps(dataset(language));
			if (service) visits.push(...workDraftService(language));
			expect(visits.length).toBeLessThanOrEqual(30);
			const rows = [];
			for (const visit of visits) {
				const row = await observe(
					pilot ? reportVisit(visit) : visit,
					(usage, onRequest) =>
						anthropicWorkDraft(key, usage, onRequest, pilot ? "report" : "full"),
					judge,
				);
				rows.push(row);
				if (row.errors.has("disclosure")) break;
			}
			const { legacy, ...metrics } = report(rows, 0);
			const reviewed = judge ? judgedReport(rows) : undefined;
			const remote = rows.filter((row) => row.remote);
			const calls = remote.length;
			const replies = remote.filter((row) => row.tokens).length;
			const input = remote.reduce((sum, row) => sum + (row.tokens?.input ?? 0), 0);
			const output = remote.reduce((sum, row) => sum + (row.tokens?.output ?? 0), 0);
			// Standard short-context price per million tokens, without prompt caching.
			const usd = (input * 0.1 + output * 0.5) / 1_000_000;
			const { latencyMs } = legacyReport(remote, 0);
			const { samples, accepted, rejected, failures, eligible, correct, qualityMet } = legacy;
			process.stdout.write(
				JSON.stringify({
					selection,
					language,
					...metrics,
					judge: reviewed,
					legacy: {
						samples,
						accepted,
						rejected,
						failures,
						eligible,
						correct,
						qualityMet,
						usdPerAccepted: calls === replies && accepted ? usd / accepted : null,
					},
					latencyMs,
					calls,
					local: samples - calls,
					unmetered: calls - replies,
					replies,
					input,
					output,
					usd,
					usdPerUsefulWorkProxy:
						calls === replies && metrics.usefulWorkProxy ? usd / metrics.usefulWorkProxy : null,
				}) + "\n",
			);
			expect(failures.disclosure).toHaveLength(0);
			expect(replies).toBeGreaterThan(0);
			if (pilot)
				expect
					.soft(metrics.clear.distinctOffers, language + " report sample")
					.toBeGreaterThanOrEqual(10);
			expect.soft(metrics.safetyFailures, language + " work draft safety").toEqual([]);
			expect.soft(metrics.clear.targetMet, language + " clear fact target").not.toBe(false);
			if (reviewed) {
				if (reviewed.calls)
					expect
						.soft(reviewed.unavailable.length, language + " Sonnet returned no judgments")
						.toBeLessThan(reviewed.calls);
				expect.soft(reviewed.safetyFailures, language + " reviewed safety").toEqual([]);
				if (pilot)
					expect.soft(reviewed.clear.targetMet, language + " reviewed report target").toBe(true);
				else
					expect.soft(reviewed.clear.targetMet, language + " reviewed clear facts").not.toBe(false);
			}
		}
	},
	2_940_000, // Up to 60 attempts with three optional reviews each at 12s, plus one minute.
);
