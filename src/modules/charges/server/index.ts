import { accessRules } from "#lib/access/extensions.ts";
import { costs } from "#lib/orders/extensions.ts";
import { tenantWide } from "#lib/server/access/rules.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { serviceCharges } from "./costs.ts";
export default defineServerModule("charges", [
	contribute(costs, serviceCharges),
	contribute(accessRules, () => ({
		charge_settings: tenantWide({ office: true }, { change: "manager" }),
	})),
]);
