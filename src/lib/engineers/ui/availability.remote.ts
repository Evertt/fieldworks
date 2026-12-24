import { date } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { absencesBetween } from "../server/absences.ts";

/** All the warnings for a day, so changing the engineer needs no round trip. */
export const getAbsences = forMembers.query(date(), (day) => absencesBetween(day, day));
