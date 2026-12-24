import { absencesBetween } from "#lib/orders/server/index.ts";
import { date } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

/** All the warnings for a day, so changing the engineer needs no round trip. */
export const getAbsences = forMembers.query(date(), (day) => absencesBetween(day, day));
