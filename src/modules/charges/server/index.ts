import { accessRules } from "#lib/access/extensions.ts";
import { companyTravel, costs } from "#lib/orders/extensions.ts";
import { tenantWide } from "#lib/server/access/rules.ts";
import { inTenant } from "#lib/server/auth/index.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { serviceCharges } from "./costs.ts";
import { chargeSettings } from "./schema.ts";
export default defineServerModule("charges", [
	contribute(costs, serviceCharges),
	contribute(companyTravel, async (runner) => {
		const [settings] = await runner
			.select({ enabled: chargeSettings.companyTravel })
			.from(chargeSettings)
			.where(inTenant(chargeSettings));
		return !!settings?.enabled;
	}),
	contribute(accessRules, () => ({
		charge_settings: tenantWide({ office: true }, { change: "manager" }),
	})),
]);
