import { moduleRemote } from "#lib/server/remote-functions.ts";
export const { query, form } = moduleRemote("quotations");
export const portal = moduleRemote("quotations", "customer");
