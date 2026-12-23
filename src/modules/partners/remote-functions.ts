import { moduleRemote } from "#lib/server/remote-functions.ts";
export const { query, form, command } = moduleRemote("partners");
export const forManagers = moduleRemote("partners", "manager");
