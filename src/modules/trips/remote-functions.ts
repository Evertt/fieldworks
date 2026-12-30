import { moduleRemote } from "#lib/server/remote-functions.ts";
export const { query, form } = moduleRemote("trips");
export const forEngineers = moduleRemote("trips", "engineer");
