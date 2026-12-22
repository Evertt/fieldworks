/**
 * What the transport module's remote functions are made with: refused with a 404 for a tenant
 * without the module (see `moduleRemote()`). The office's planners and warehouse staff use
 * `query` and `command`; the drivers, in the engineer portal, `forDrivers`.
 */
import { moduleRemote } from "#lib/server/remote-functions.ts";

export const { query, command } = moduleRemote("transport");
export const forDrivers = moduleRemote("transport", "engineer");
