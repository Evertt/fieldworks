import { canStoreCompanyTravel } from "#lib/orders/server/index.ts";

import { query } from "./remote-functions.ts";

export const getTravelAvailability = query(() => canStoreCompanyTravel());

export { getSettings as getCharges, saveSettings as saveCharges } from "./server/settings.ts";
