import { date } from "#lib/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { absences } from "../extensions.ts";

/** All the warnings for a day, so changing the engineer needs no round trip. */
export const getAbsences = forMembers.query(date(), async (start) =>
	(await collect(absences, { start, end: start })).flat(),
);
