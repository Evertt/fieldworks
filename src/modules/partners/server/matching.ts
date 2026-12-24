import { and, eq } from "drizzle-orm";

import { importCustomer, importSite } from "#lib/customers/server/index.ts";
import { importUnit } from "#lib/equipment/server/index.ts";
import { listedUnitsOf } from "#lib/orders/server/index.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customer, customerSite, equipment, equipmentCategory } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { partnerCustomer, partnerSite } from "./schema.ts";

const address = {
	name: customerSite.name,
	city: customerSite.city,
	country: customerSite.country,
	address: customerSite.address,
	postalCode: customerSite.postalCode,
};
/** Take only the sites on the job. Without units, use the sole site or just the customer's city. */
export async function jobSite(tx: Transaction, id: number, customerId: number) {
	const owner = orNotFound(
		await tx
			.select({
				name: customer.name,
				city: customer.city,
				country: customer.country,
				contactName: customer.contactName,
				email: customer.email,
				phone: customer.phone,
			})
			.from(customer)
			.where(idInTenant(customer, customerId)),
		m.customers_not_found(),
	);
	const units = (
		await listedUnitsOf([id], {
			tx,
			columns: {
				siteId: equipment.siteId,
				installedAt: equipment.installedAt,
				category: equipmentCategory.name,
				site: address,
			},
		})
	).get(id)!;
	const sites = new Map(units.map((unit) => [String(unit.siteId), unit.site]));
	if (!sites.size) {
		const rows = await tx
			.select({ id: customerSite.id, ...address })
			.from(customerSite)
			.where(and(inTenant(customerSite), eq(customerSite.customerId, customerId)))
			.limit(2);
		if (rows.length === 1) {
			const [{ id: siteId, ...site }] = rows;
			sites.set(String(siteId), site);
		} else
			sites.set("city-" + customerId, {
				name: owner.city,
				city: owner.city,
				country: owner.country,
				address: "",
				postalCode: "",
			});
	}
	return { owner, customerId, units, sites };
}

export async function match(
	tx: Transaction,
	peer: string,
	job: Awaited<ReturnType<typeof jobSite>>,
) {
	const { organizationId } = currentTenant();
	const known = await tx.query.partnerCustomer.findFirst({
		where: and(
			inTenant(partnerCustomer),
			eq(partnerCustomer.peer, peer),
			eq(partnerCustomer.source, job.customerId),
		),
	});
	let customerId = known?.customerId;
	const ids = new Map<string, number>();
	for (const [source, site] of job.sites) {
		const mapped = await tx.query.partnerSite.findFirst({
			where: and(inTenant(partnerSite), eq(partnerSite.peer, peer), eq(partnerSite.source, source)),
		});
		if (mapped) {
			ids.set(source, mapped.siteId);
			continue;
		}
		let siteId: number;
		if (customerId === undefined) {
			const created = await importCustomer(tx, job.owner, site);
			customerId = created.customerId;
			siteId = created.siteId;
			await tx
				.insert(partnerCustomer)
				.values({ organizationId, peer, source: job.customerId, customerId });
		} else siteId = await importSite(tx, customerId, site);
		await tx.insert(partnerSite).values({ organizationId, peer, source, siteId });
		ids.set(source, siteId);
	}
	if (customerId === undefined) throw new Refused(m.partnerships_collision());
	const units: number[] = [];
	const existingUnits = await tx
		.select({
			id: equipment.id,
			serial: equipment.serialNumber,
			customerId: equipment.customerId,
			siteId: equipment.siteId,
		})
		.from(equipment)
		.where(
			and(
				inTenant(equipment),
				inList(
					equipment.serialNumber,
					job.units.map((unit) => unit.serialNumber),
				),
			),
		);
	const bySerial = new Map(existingUnits.map((unit) => [unit.serial, unit]));
	for (const {
		serialNumber,
		manufacturer,
		model,
		name,
		installedAt,
		category,
		siteId: origin,
	} of job.units) {
		const siteId = ids.get(String(origin))!;
		const existing = bySerial.get(serialNumber);
		if (existing && (existing.customerId !== customerId || existing.siteId !== siteId))
			throw new Refused(m.partnerships_collision());
		units.push(
			existing?.id ??
				(await importUnit(
					tx,
					{ customerId, siteId, serialNumber, manufacturer, model, name, installedAt },
					category,
				)),
		);
	}
	return { customerId, units };
}
