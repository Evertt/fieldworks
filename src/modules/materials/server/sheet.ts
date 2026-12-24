import { and, eq } from "drizzle-orm";

import type { Destination } from "#lib/imports/extensions.ts";
import { isOneOf } from "#lib/one-of.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";

import { materialUnits } from "../model.ts";
import { nameRefusal } from "./materials.ts";
import { material } from "./schema.ts";

export const materialSheet: Destination = {
	key: "materials",
	label: m.materials_title,
	headers: ["sku", "name", "unit", "price"],
	check(tx) {
		const { organizationId } = currentTenant();
		const keys = new Set<string>(),
			names = new Set<string>();
		return async ({ sku, name, unit, price }) => {
			if (!name) return m.settings_csv_required();
			if (keys.has(sku) || names.has(name.toLowerCase())) return m.settings_csv_duplicate();
			keys.add(sku);
			names.add(name.toLowerCase());
			if (!isOneOf(materialUnits, unit) || !/^\d{1,8}([.,]\d{1,2})?$/.test(price))
				return m.settings_csv_price();
			const [whole, fraction = ""] = price.split(/[.,]/);
			const data = {
				sku,
				name,
				unit,
				unitPrice: Number(whole) * 100 + Number(fraction.padEnd(2, "0")),
			};
			const [before] = await tx
				.select()
				.from(material)
				.where(and(inTenant(material), eq(material.sku, sku)));
			if (before && before.unit !== unit) return m.settings_csv_price();
			const refusal = await nameRefusal(name, before?.id, tx);
			if (refusal) return refusal;
			return {
				existing: !!before,
				apply: async () => {
					const [after] = before
						? await tx.update(material).set(data).where(idInTenant(material, before.id)).returning()
						: await tx
								.insert(material)
								.values({ ...data, organizationId, stock: 0 })
								.returning();
					await recordActivity(tx, {
						action: before ? "updated" : "created",
						subject: { type: "material", id: after.id, label: sku },
						before,
						after,
					});
				},
			};
		};
	},
};
