import * as v from "valibot";

import { date } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { absencesBetween } from "../server/absences.ts";

/**
 * All the warnings for a day, or for the days of a job of several, so changing the engineer needs no
 * round trip.
 */
export const getAbsences = forMembers.query(
	v.union([date(), v.object({ from: date(), until: date() })]),
	(asked) =>
		asked instanceof Temporal.PlainDate
			? absencesBetween(asked, asked)
			: absencesBetween(asked.from, asked.until),
);
