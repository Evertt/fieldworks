/** The automations module's gated remote functions, see `#lib/server/remote-functions.ts`. */
import { moduleRemote } from "#lib/server/remote-functions.ts";

export const { query, form } = moduleRemote("automations");
export const forManagers = moduleRemote("automations", "manager");
export const forEngineers = moduleRemote("automations", "engineer");
export const forCustomers = moduleRemote("automations", "customer");
