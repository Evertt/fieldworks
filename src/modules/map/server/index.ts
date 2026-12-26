/** The map module's part in the daily run: engineers' positions of more than a day ago go. */
import { daily } from "#lib/jobs/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { forgetOldPositions } from "./positions.ts";

export default defineServerModule("map", [
	contribute(daily, async () => ({ "map.positions_forgotten": await forgetOldPositions() })),
]);
