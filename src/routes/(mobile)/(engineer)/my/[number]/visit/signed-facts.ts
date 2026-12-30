import { labourBasis, photoFacts } from "#lib/orders/index.ts";
import { m } from "#lib/paraglide/messages.js";
import { signedRows, watchSignedWork } from "#lib/shells/engineer/visit-edits.svelte.ts";

import type { getMyOrder } from "../../engineer.remote.ts";

type Visit = Awaited<ReturnType<typeof getMyOrder>>;

/** Watch only what the two people sign. Scheduling, contacts and internal notes can
 * change independently. A different order or customer gets a new form on the page. */
export function watchSignedVisit(visit: () => Visit) {
	watchSignedWork(m.portal_work_changed, () => [
		visit().order.description,
		visit().order.customerRemarks,
	]);
	watchSignedWork(m.portal_report_review, () => visit().workPerformed);
	watchSignedWork(m.portal_equipment_changed, () => [
		signedRows(visit().sites, (site) => [
			site.id,
			site.address,
			site.postalCode,
			site.city,
			site.country,
		]),
		signedRows(visit().order.units, (unit) => [
			unit.id,
			unit.serialNumber,
			unit.site.id,
			unit.locationId,
		]),
	]);
	watchSignedWork(m.portal_photos_changed, () => photoFacts(visit().photos));
	watchSignedWork(m.portal_time_changed, () => [
		labourBasis(visit().order.laborHours, visit().time).minutes,
		// The work order gives travel per visit, combining both legs.
		signedRows(visit().time, (entry) => [
			entry.day,
			entry.engineerId,
			entry.workStart,
			entry.workEnd,
			entry.breakMinutes,
			entry.workMinutes,
			entry.extraMinutes,
			entry.extraMinutes ? entry.extraDescription : null,
			entry.extraMinutes > 0 && entry.extraUnforeseen,
			entry.correctionMinutes,
			entry.travelToMinutes + entry.travelBackMinutes,
			entry.distanceTo + entry.distanceBack,
		]),
	]);
}
