import * as v from "valibot";

import { canStoreCompanyTravel } from "#lib/orders/server/index.ts";
import { wholeIn, cents } from "#lib/schema.ts";
import { defineTenantSettings } from "#lib/server/modules/settings.ts";

import { chargeSettings } from "./schema.ts";

const rate = () => v.pipe(cents(), wholeIn({ max: 1000000, tooHigh: m.charges_limit }));
export const { getSettings, saveSettings } = defineTenantSettings("charges", chargeSettings, {
	subject: "charge_settings",
	schema: v.object({
		companyTravel: v.optional(
			v.pipe(
				v.picklist(["order", "hours"]),
				v.check(
					(choice) => choice === "order" || canStoreCompanyTravel(),
					m.charges_hours_disabled,
				),
				v.transform((choice) => choice === "hours"),
			),
		),
		travel: rate(),
		distance: rate(),
		callOut: rate(),
		extra: rate(),
	}),
});
