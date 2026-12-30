import { WORK_DRAFT_TENANTS } from "$app/env/private";
import * as v from "valibot";

import { directionsTo } from "#lib/customers/index.ts";
import { engineerWorkStatuses, type OrderStatus } from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";
import { meetingSite } from "#lib/orders/index.ts";
import { reserveDraftRequest, type WorkRecord } from "#lib/orders/server/index.ts";
import { getLocale } from "#lib/paraglide/runtime.js";
import { wholeIn } from "#lib/schema.ts";
import { currentTenant } from "#lib/server/auth/index.ts";
import { collect } from "#lib/server/extensions.ts";
import { arrivalFinding } from "#lib/shells/engineer/extensions.ts";

import { jobContact } from "./work.ts";

/** No provider is registered for field data. Synthetic tests can rank supplied source indexes.
 * The provider never supplies wording, quantities, units, dates or destinations. */
type Ranker = (
	input: { language: string; slots: number; findings: string[] },
	signal: AbortSignal,
) => Promise<string>;
export const arrivalProviders = new Map<string, Ranker>();

function selected() {
	const { organizationId } = currentTenant();
	return WORK_DRAFT_TENANTS.includes(organizationId) && arrivalProviders.get(organizationId);
}

const maximum = 20;

/** Beside the planned scope, keep room for the contact and current instructions first.
 * Only dispatch can say parts are ready. Stock and the planner's triage are not evidence. */
export async function arrivalBriefing(
	job: Parameters<typeof jobContact>[0] & {
		id: number;
		status: OrderStatus;
		planningRemarks: string | null;
	},
	{ sites, siteId, units }: WorkRecord<"engineer">,
) {
	if (!isOneOf(engineerWorkStatuses, job.status)) return null;
	const site = meetingSite(sites, siteId);
	const place =
		site && (site.accessNotes || siteId !== null || site.address.trim())
			? { name: site.name, detail: site.accessNotes || site.address, url: directionsTo(site) }
			: null;
	const planning = job.planningRemarks?.trim() || null;
	const contact = jobContact(job);
	const slots = 3 - [place, planning, contact.phone].filter(Boolean).length;
	const provider = selected();
	const rows =
		units.length && slots
			? await collect(arrivalFinding, {
					orderId: job.id,
					unitIds: units.map(({ id }) => id),
					limit: provider ? maximum + 1 : 1,
				})
			: [];
	const candidates = rows.flat().flatMap((point) => {
		const unit = units.find(({ id }) => id === point.unitId);
		return unit ? [{ ...point, serial: unit.serialNumber }] : [];
	});
	const finding = candidates.at(0) ?? null;
	if (!place && !planning && !finding && !(contact.phone && (job.contactName || job.contactPhone)))
		return null;
	// Never silently truncate a candidate list or a statement containing a qualification.
	const canRank =
		!!provider &&
		candidates.length > slots &&
		candidates.length <= maximum &&
		candidates.every((point) => point.text.length <= 500);
	return {
		briefing: {
			place,
			contact,
			planning,
			finding,
			canRank,
			others: candidates.slice(1, slots),
		},
		candidates,
		slots,
		orderId: job.id,
	};
}

type Briefing = Awaited<ReturnType<typeof arrivalBriefing>>;

/** Re-read the assignment and sources after ranking. Newer inspections can retire an old rejection. */
export async function shortlistFindings(read: () => Promise<Briefing>) {
	const before = await read();
	const provider = selected();
	if (!provider) return null;
	if (!before?.briefing.canRank) return "changed" as const;
	const release = reserveDraftRequest(currentTenant().organizationId);
	if (!release) return null;
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const { slots, candidates } = before;
	let indexes: number[];
	try {
		const response = await Promise.race([
			provider(
				{ language: getLocale(), slots, findings: candidates.map((point) => point.text) },
				controller.signal,
			),
			new Promise<null>((resolve) => {
				timer = setTimeout(() => {
					controller.abort();
					resolve(null);
				}, 2000);
			}),
		]);
		if (!response || response.length > 64) return null;
		indexes = v.parse(
			v.pipe(v.array(wholeIn({ min: 0, max: candidates.length - 1 })), v.length(slots)),
			JSON.parse(response),
		);
		if (new Set(indexes).size !== indexes.length) return null;
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
		release();
	}
	const after = await read();
	if (
		selected() !== provider ||
		!after?.briefing.canRank ||
		JSON.stringify(after) !== JSON.stringify(before)
	)
		return "changed" as const;
	return indexes.map((index) => candidates[index]);
}
