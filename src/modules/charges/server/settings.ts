import * as v from "valibot";

import { cents } from "#lib/schema.ts";
import { defineTenantSettings } from "#lib/server/modules/settings.ts";

import { chargeSettings } from "./schema.ts";

const rate = () => v.pipe(cents(), v.maxValue(1000000, m.charges_limit));
export const { getSettings, saveSettings } = defineTenantSettings("charges", chargeSettings, {
	subject: "charge_settings",
	settingsOnly: true,
	schema: v.object({ travel: rate(), distance: rate(), callOut: rate(), extra: rate() }),
});
