import { dayOf } from "#lib/dates.ts";
import { demoOrganizations } from "#lib/server/db/demo.ts";
import { insertRows } from "#lib/server/db/parameters.ts";
import { demoJobs } from "#lib/server/db/seed/external-orders.ts";
import { defineSeed } from "#lib/server/db/seed/module-seed.ts";

import { partnerCustomer, partnerShare, partnerSite, partnership } from "./schema.ts";

const cases = [
	["awaiting_acceptance", "Geleider controleren"],
	["quote", "Sluitrand afstellen"],
	["scheduled", "Loopwielen vervangen"],
	["on_the_way", "Bedieningspaneel nakijken"],
	["in_progress", "Aandrijving testen"],
	["completed", "Fotocel vervangen"],
	["rejected", "Veerpakket vervangen"],
	["withdrawn", "Scharnieren smeren"],
] as const;

export default defineSeed({
	async run({ tx, tenants, log, store }) {
		const { north, shltr, south } = demoOrganizations;
		const enabled = (id: string) => tenants.some((t) => t.id === id);
		if (!enabled(north.id) || !enabled(shltr.id)) return;
		const [sender, receiver] = await tx
			.insert(partnership)
			.values([
				{
					organizationId: north.id,
					peer: shltr.id,
					name: shltr.name,
					state: "active",
					key: "demo",
				},
				{
					organizationId: shltr.id,
					peer: north.id,
					name: north.name,
					state: "active",
					key: "demo",
				},
			])
			.returning();
		if (enabled(south.id))
			await insertRows(tx, partnership, [
				{
					organizationId: shltr.id,
					peer: south.id,
					name: south.name,
					state: "sent",
					key: "invitation",
				},
				{
					organizationId: south.id,
					peer: shltr.id,
					name: shltr.name,
					state: "received",
					key: "invitation",
				},
			]);
		const name = "Werkplaats Ede";
		const source = await demoJobs(tx, north.id, name);
		const target = await demoJobs(tx, shltr.id, name);
		const mapping = { organizationId: shltr.id, peer: north.id };
		await tx
			.insert(partnerCustomer)
			.values({ ...mapping, source: source.owner.id, customerId: target.owner.id });
		await tx
			.insert(partnerSite)
			.values({ ...mapping, source: String(source.site.id), siteId: target.site.id });
		for (const [status, title] of cases) {
			const description = "Partner · " + title;
			const reason = status === "rejected" ? "Geen onderdelen beschikbaar." : null;
			const { job } = await source.add(description, "quote");
			const {
				job: copy,
				file,
				result,
			} = await target.add(
				description,
				status === "withdrawn" || status === "rejected" ? "cancelled" : status,
				{
					reporterName: north.name,
					rejectionReason: status === "withdrawn" ? "Ingetrokken" : reason,
				},
			);
			if (file) store?.(file);
			const shared = {
				key: "demo-" + status,
				path: [north.id, shltr.id],
				brief: { description, priority: job.priority, day: null },
				conflicts: [],
				message: "Meld je bij de receptie.",
				reason,
				status,
				day: copy.scheduledFor ? dayOf(copy.scheduledFor).toString() : null,
				result,
				note: result ? "Fotocel vervangen en getest." : null,
			};
			await insertRows(tx, partnerShare, [
				{
					...shared,
					organizationId: north.id,
					partnerId: sender.id,
					orderId: job.id,
					number: copy.number,
					incoming: false,
				},
				{
					...shared,
					organizationId: shltr.id,
					partnerId: receiver.id,
					orderId: copy.id,
					number: job.number,
					incoming: true,
				},
			]);
			log(
				[job, copy].map((order) => ({
					organizationId: order.organizationId,
					subjectType: "order",
					subjectId: String(order.id),
					subjectLabel: order.number,
					action: "created",
					userName: "",
					note: order === job ? shltr.name : north.name,
					createdAt: order.createdAt,
				})),
			);
		}
	},
});
