import { directionsTo } from "#lib/customers/index.ts";
import { engineerWorkStatuses, type OrderStatus } from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";
import { meetingSite } from "#lib/orders/index.ts";
import type { WorkRecord } from "#lib/orders/server/index.ts";
import { arrivalFinding } from "#lib/portal/extensions.ts";
import { collect } from "#lib/server/extensions.ts";

import { jobContact } from "./work.ts";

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
	const findings =
		units.length && !(place && planning && contact.phone)
			? await collect(arrivalFinding, { orderId: job.id, unitIds: units.map(({ id }) => id) })
			: [];
	const prior = findings.find((point) => point !== null);
	const unit = prior && units.find(({ id }) => id === prior.unitId);
	const finding = prior && unit ? { ...prior, serial: unit.serialNumber } : null;
	if (!place && !planning && !finding && !(contact.phone && (job.contactName || job.contactPhone)))
		return null;
	return { place, contact, planning, finding };
}
