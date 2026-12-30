import { moduleRemote } from "#lib/server/remote-functions.ts";
export const { query } = moduleRemote("workforce");
export const managers = moduleRemote("workforce", "manager");
export const forEngineers = moduleRemote("workforce", "engineer");
