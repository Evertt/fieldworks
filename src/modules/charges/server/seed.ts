import { defineSeed } from "#lib/server/db/seed/module-seed.ts";

import { chargeSettings } from "./schema.ts";
export default defineSeed({
	async run({ tx, tenants }) {
		for (const tenant of tenants)
			if (tenant.slug === "shltr") {
				await tx.insert(chargeSettings).values({
					organizationId: tenant.id,
					travel: 5200,
					distance: 45,
					callOut: 3500,
					extra: 2000,
				});
			}
	},
});
