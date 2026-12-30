import { directionsTo } from "#lib/customers/index.ts";
import { engineerWorkStatuses, type OrderStatus } from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";
import { meetingSite } from "#lib/orders/index.ts";
import type { WorkRecord } from "#lib/orders/server/index.ts";
import { collect } from "#lib/server/extensions.ts";
import { arrivalFinding } from "#lib/shells/engineer/extensions.ts";

import { jobContact } from "./work.ts";

/** At most three lines beside the planned scope: the contact and current instructions first, then
 * the newest findings while there's room.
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
	const rows =
		units.length && slots
			? await collect(arrivalFinding, {
					orderId: job.id,
					unitIds: units.map(({ id }) => id),
					limit: slots,
				})
			: [];
	const findings = rows.flat().flatMap((point) => {
		const unit = units.find(({ id }) => id === point.unitId);
		return unit ? [{ ...point, serial: unit.serialNumber }] : [];
	});
	const named = contact.phone && (job.contactName || job.contactPhone);
	if (!place && !planning && !findings.length && !named) return null;
	return { place, contact, planning, findings: findings.slice(0, slots) };
}
