/** What the map module's remote functions are made with: the office's, and the engineers' own. */
import { moduleRemote } from "#lib/server/remote-functions.ts";

export const { query, command } = moduleRemote("map");
export const forEngineers = moduleRemote("map", "engineer");
