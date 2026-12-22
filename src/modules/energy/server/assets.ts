/**
 * A site's asset register ("Per asset"): its consumers with their meters and state, and the demo's
 * safe control of them. A command (a setpoint, or on and off) is checked here as the page checks it
 * (`../assets.ts`): refused for an asset that's offline or monitored only, or a value outside its
 * range. No installation is controlled: the command is the confirmed state at once, logged against
 * the asset (who, what, from and to) with the site as its parent, so the audit trail shows it. Ids
 * come from the client: an asset of another site or tenant is a 404.
 */
import { and, asc, eq } from "drizzle-orm";

import { recordActivity } from "#lib/server/activity/index.ts";
import { idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { commandChange, commandRefusal } from "../assets.ts";
import { refusalMessage } from "../display.ts";
import { energyConsumer, energyZone } from "./schema.ts";
import { siteRow, siteSubject } from "./sites.ts";

/** The columns of an asset the page shows. */
const assetColumns = {
	id: energyConsumer.id,
	code: energyConsumer.code,
	name: energyConsumer.name,
	ratedKw: energyConsumer.ratedKw,
	category: energyConsumer.category,
	meterId: energyConsumer.meterId,
	protocol: energyConsumer.protocol,
	medium: energyConsumer.medium,
	location: energyConsumer.location,
	control: energyConsumer.control,
	setpoint: energyConsumer.setpoint,
	setpointMin: energyConsumer.setpointMin,
	setpointMax: energyConsumer.setpointMax,
	setpointUnit: energyConsumer.setpointUnit,
	on: energyConsumer.on,
	online: energyConsumer.online,
	zoneId: energyZone.id,
	zoneCode: energyZone.code,
	zoneName: energyZone.name,
	floor: energyZone.floor,
};

/** The energy site `siteId`'s assets (its consumers in its zones), in the zones' order. */
export async function siteAssets(siteId: number) {
	const site = await siteRow(siteId);
	return db
		.select(assetColumns)
		.from(energyConsumer)
		.innerJoin(...tenantJoin(energyZone, energyConsumer.zoneId))
		.where(and(inTenant(energyConsumer), eq(energyZone.energySiteId, site.id)))
		.orderBy(asc(energyZone.position), asc(energyConsumer.position), asc(energyConsumer.id));
}

/**
 * Sends the demo command `value` to the asset `assetId` of the energy site `siteId`: its setpoint,
 * or 1 (on) / 0 (off) for a switch. Refused for an asset that's offline or monitored only, a value
 * outside its range or one it has already; else it's the asset's confirmed state, and logged.
 */
export async function commandAsset(siteId: number, assetId: number, value: number) {
	const site = await siteRow(siteId);
	await db.transaction(async (tx) => {
		const found = orNotFound(
			await tx
				.select(assetColumns)
				.from(energyConsumer)
				.innerJoin(...tenantJoin(energyZone, energyConsumer.zoneId))
				.where(and(idInTenant(energyConsumer, assetId), eq(energyZone.energySiteId, site.id))),
			m.energy_setup_consumer_not_found(),
		);
		const refusal = commandRefusal(found, value);
		if (refusal) throw new Refused(refusalMessage(refusal, found));
		const after = commandChange(found, value);
		await tx.update(energyConsumer).set(after).where(idInTenant(energyConsumer, found.id));
		await recordActivity(tx, {
			action: "asset_commanded",
			subject: { type: "energy_consumer", id: found.id, label: found.name },
			parent: siteSubject(site),
			before: { setpoint: found.setpoint, on: found.on },
			after,
			note: m.energy_asset_command_note(),
		});
	});
}
