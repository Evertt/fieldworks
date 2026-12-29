import { idInTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { order } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { Refused } from "#lib/server/refused.ts";

import { serviceReportFacts } from "../extensions.ts";
import { currentVisit } from "./propose-work-draft.ts";
import { workSitesOf } from "./work-record.ts";

export async function sharedReportSite(orderId: number, runner?: Transaction) {
	const places = (await workSitesOf([orderId], runner)).get(orderId);
	return places && !places.ambiguous && places.sites.length < 2;
}

/** Project only facts the work order already shows its full reader. Never pass a whole row,
 * the PDF parts, or the engineer's own notes on to the editor. No provider is involved. */
export function serviceReport(visit: { id: number; customerId: number; owner: string }) {
	return db.transaction(async (runner) => {
		await currentVisit(runner, visit);
		if (!(await sharedReportSite(visit.id, runner))) throw new Refused(m.common_save_changed());
		const [job] = await runner
			.select({ description: order.description })
			.from(order)
			.where(idInTenant(order, visit.id));
		const facts = (await collect(serviceReportFacts, { orderId: visit.id, runner })).flat();
		const materials: string[] = [];
		const findings: { text: string; rejected: boolean }[] = [];
		const incomplete: string[] = [];
		const advice: string[] = [];
		for (const fact of facts) {
			if (fact.kind === "material") {
				materials.push([fact.name, fact.quantity].join(" · "));
			} else if (fact.kind === "incomplete") {
				incomplete.push(fact.serial);
			} else {
				findings.push({
					text: [fact.serial, fact.outcome, ...fact.rejected].join(" · "),
					rejected: !!fact.rejected.length,
				});
				if (fact.advice) advice.push([fact.serial, fact.advice].join(" · "));
			}
		}
		return { problem: job.description, materials, findings, advice, incomplete };
	});
}
