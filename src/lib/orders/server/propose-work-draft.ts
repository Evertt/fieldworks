import { WORK_DRAFT_TENANTS } from "$app/env/private";
import { isHttpError } from "@sveltejs/kit";

import { currentDay } from "#lib/dates.ts";
import { unitTitle } from "#lib/equipment/index.ts";
import type { OrderStatus } from "#lib/models.ts";
import { getLocale } from "#lib/paraglide/runtime.js";
import { visibleOrNone } from "#lib/server/access/index.ts";
import {
	asWorker,
	currentTenant,
	engineerOrderNotFound,
	noteOwner,
} from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { collect } from "#lib/server/extensions.ts";
import { Refused } from "#lib/server/refused.ts";

import { inSpan, memberSpan, type Planned, type WorkerDays } from "../appointment.ts";
import { draftParts } from "../extensions.ts";
import { fieldActions } from "../lifecycle.ts";
import { myDaysOn } from "./crew.ts";
import { findEngineerOrder } from "./field.ts";
import { listedUnitsOf } from "./units.ts";
import { visibleWorkText } from "./work-draft-anthropic.ts";
import { demoWorkDraft } from "./work-draft-demo.ts";
import { recordPilotEvent, type recordPilotOutcome } from "./work-draft-pilot-metrics.ts";
import { workReport } from "./work-draft-report.ts";
import {
	extractWorkDraft,
	workDraftCandidateLimit,
	workDraftLabelLimit,
	workDraftTextLimit,
	type WorkDraftProvider,
} from "./work-draft.ts";
import { pilotTenant, pilotEnabled, pilotRequest } from "./work-report-pilot.ts";

/** Tests can register a fixture provider. A key alone never enables paid work drafts. */
export const workDraftProviders = new Map<string, WorkDraftProvider>();

/** One process on Node, one object on Cloudflare. No request content or answers kept. */
const usage = new Map<string, { active: number; starts: number[] }>();
export function reserveDraftRequest(organizationId: string) {
	const now = Date.now();
	const budget = usage.get(organizationId) ?? { active: 0, starts: [] };
	budget.starts = budget.starts.filter((at) => now - at < 60_000);
	if (budget.active >= 2 || budget.starts.length >= 10) return;
	budget.starts.push(now);
	budget.active++;
	usage.set(organizationId, budget);
	return () => {
		budget.active--;
	};
}

interface Explanation {
	pilot?: "full" | true;
	id: number;
	customerId: number;
	owner: string;
	text: string;
}

function selected() {
	const { organizationId } = currentTenant();
	// A pilot tenant never falls through to a synthetic provider.
	if (pilotTenant() || !WORK_DRAFT_TENANTS.includes(organizationId)) return;
	return workDraftProviders.get(organizationId) ?? demoWorkDraft(organizationId);
}

function onShift(job: Planned, days?: WorkerDays) {
	if (!days) return true;
	const span = memberSpan(job, { days });
	return span && inSpan(span, currentDay());
}

/** Only an offer. The command checks the assignment again before and after generation. */
export async function reportToolsFor(
	job: Planned & { status: OrderStatus },
	days: WorkerDays | undefined,
) {
	if (!fieldActions(job.status).work || !onShift(job, days)) return;
	const { engineerId } = await asWorker();
	if (pilotEnabled()) return { limit: workDraftTextLimit, engineerId, pilot: "full" as const };
	return { limit: selected() ? workDraftTextLimit : undefined, engineerId };
}

export async function currentVisit(
	runner: Runner,
	{ id, customerId, owner }: Omit<Explanation, "text">,
) {
	const job = await findEngineerOrder(runner, { id }, "work");
	if (owner !== noteOwner() || customerId !== job.customerId)
		throw new Refused(m.common_save_changed());
	const days = (await myDaysOn([id], runner)).get(id);
	if (!onShift(job, days)) engineerOrderNotFound({ id });
}

async function candidates(runner: Runner, id: number, text: string) {
	if (!currentTenant().modules.length) return { units: [], parts: [] };
	const listed =
		(await listedUnitsOf([id], { tx: runner, where: await visibleOrNone("equipment") })).get(id) ??
		[];
	// Keep word order for catalogue phrases such as “wire rope”.
	const words = text.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
	const matches = (
		await collect(draftParts, { runner, words, limit: workDraftCandidateLimit })
	).flat();
	// Never make a match look unique by silently dropping the other candidates.
	const units =
		listed.length > workDraftCandidateLimit
			? []
			: listed.map((unit) => ({
					id: String(unit.id),
					label: [unit.serialNumber, unitTitle(unit)]
						.filter(Boolean)
						.join(" · ")
						.slice(0, workDraftLabelLimit),
				}));
	const parts =
		matches.length > workDraftCandidateLimit
			? []
			: matches.map((part) => ({
					id: String(part.id),
					label: `${part.name} (${part.sku})`.slice(0, workDraftLabelLimit),
					unit: part.unit,
					whole: part.whole,
				}));
	return { units, parts };
}

/** No raw report, suggestion, user or order identifier enters the metrics tables. */
export async function recordReportTrialEvent(
	input: Omit<Explanation, "text" | "pilot"> & Parameters<typeof recordPilotEvent>[0],
) {
	await currentVisit(db, input);
	if (!pilotEnabled()) return;
	const { event, mode, seconds } = input;
	await recordPilotEvent({ event, mode, seconds });
}

/** Read the assignment and its candidates together. The provider runs outside that transaction. */
export async function proposeWorkDraft(input: Explanation) {
	const { organizationId, modules } = currentTenant();
	// Only the client that disclosed equipment and material sharing may request the pilot.
	const pilot = input.pilot === "full" ? pilotRequest() : undefined;
	const provider = input.pilot ? pilot?.provider : selected();
	const plain = { kind: "plain", text: input.text } as const;
	const visible = visibleWorkText(input.text);
	if (!provider) {
		await currentVisit(db, input);
		return plain;
	}
	const enabled = () => (pilot ? pilotEnabled() : selected() === provider);
	let release: (() => void) | undefined;
	let outcome: Parameters<typeof recordPilotOutcome>[0] | undefined;
	try {
		const choices = await db.transaction(async (tx) => {
			await currentVisit(tx, input);
			release = reserveDraftRequest(organizationId);
			// Only optional candidate reads can fail soft. The assignment check above must refuse.
			if (!release || !visible) return;
			try {
				return await candidates(tx, input.id, visible);
			} catch (error) {
				if (isHttpError(error) || error instanceof Refused) throw error;
				return;
			}
		});
		if (!choices) {
			outcome = !release ? "limited" : !visible ? "withheld" : "failed";
			return plain;
		}
		outcome = "discarded";
		if (!enabled()) return plain;
		// The adapter needs the original to detect hidden terms repeated in labels or replies.
		const result = await extractWorkDraft(
			{ text: input.text, language: getLocale(), ...choices },
			provider,
		);
		await currentVisit(db, input);
		if (!enabled()) return plain;
		outcome = "failed";
		if (result.kind !== "draft") return result;
		const report = workReport(result.work, choices.units, visible);
		const draft = modules.length ? result : { ...result, findings: [], parts: [], times: [] };
		if (
			!report &&
			!draft.followUp.length &&
			!draft.times.length &&
			!draft.findings.some((item) => item.unitId !== null) &&
			!draft.parts.length
		)
			return plain;
		outcome = "offered";
		return { ...draft, report };
	} finally {
		release?.();
		if (outcome) await pilot?.record(outcome);
	}
}
