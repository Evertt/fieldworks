import { canStoreCompanyTravel } from "#lib/orders/server/index.ts";
import { moduleRemote } from "#lib/server/remote-functions.ts";
export const getTravelAvailability = moduleRemote("charges").query(() => canStoreCompanyTravel());

export { getSettings as getCharges, saveSettings as saveCharges } from "./server/settings.ts";
