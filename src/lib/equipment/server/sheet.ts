import { and, eq } from "drizzle-orm";

import { equipmentSubject } from "#lib/activity/index.ts";
import type { Destination } from "#lib/imports/extensions.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { idInTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { customer, customerSite, equipment } from "#lib/server/db/schema.ts";

import { importUnit, importCategory } from "./import.ts";
import { unitBySerial } from "./lookup.ts";

export const equipmentSheet: Destination = {
	key: "equipment",
	label: m.equipment_title,
	headers: ["serial", "code", "site", "manufacturer", "model", "category", "installed", "name"],
	check(tx) {
		const seen = new Set<string>();
		return async (r) => {
			const serialNumber = r.serial.toUpperCase();
			if (!/^[A-Z0-9-]{1,40}$/.test(serialNumber)) return m.settings_csv_key();
			if (seen.has(serialNumber)) return m.settings_csv_duplicate();
			seen.add(serialNumber);
			if (!r.manufacturer || !r.model || !r.category || !r.code || !r.site)
				return m.settings_csv_required();
			let installedAt: Temporal.PlainDate;
			try {
				if (!/^\d{4}-\d\d-\d\d$/.test(r.installed)) return m.settings_csv_date();
				installedAt = Temporal.PlainDate.from(r.installed);
			} catch {
				return m.settings_csv_date();
			}
			const matches = await tx
				.select({ customerId: customer.id, siteId: customerSite.id })
				.from(customerSite)
				.innerJoin(...tenantJoin(customer, customerSite.customerId))
				.where(
					and(inTenant(customerSite), eq(customer.code, r.code), eq(customerSite.name, r.site)),
				);
			if (matches.length !== 1) return m.settings_csv_owner();
			const [unit] = await tx.select().from(equipment).where(unitBySerial.where(serialNumber));
			const [owner] = matches;
			if (unit && (owner.customerId !== unit.customerId || unit.siteId !== owner.siteId))
				return m.settings_csv_owner();
			const data = {
				...owner,
				serialNumber,
				manufacturer: r.manufacturer,
				model: r.model,
				installedAt,
				name: r.name || null,
			};
			return {
				existing: !!unit,
				apply: async () => {
					if (!unit) {
						await importUnit(tx, data, r.category);
						return;
					}
					const after = { ...data, categoryId: await importCategory(tx, r.category) };
					await tx.update(equipment).set(after).where(idInTenant(equipment, unit.id));
					await recordActivity(tx, {
						action: "updated",
						subject: equipmentSubject(unit),
						before: unit,
						after,
					});
				},
			};
		};
	},
};
