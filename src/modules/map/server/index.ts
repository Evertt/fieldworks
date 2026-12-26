/** The map module's part in the daily run: engineers' positions of more than a day ago go,
 * also once the module is off. */
import { sweeps } from "#lib/jobs/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { forgetOldPositions } from "./positions.ts";

export default defineServerModule("map", [
	contribute(sweeps, async () => ({ "map.positions_forgotten": await forgetOldPositions() })),
]);
