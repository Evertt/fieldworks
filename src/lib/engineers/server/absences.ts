import type { Transaction } from "#lib/server/db/index.ts";
import { collect } from "#lib/server/extensions.ts";

import { absences } from "../extensions.ts";

/** Who of the tenant's engineers is away in the days `start` through `end`, as the modules know it. */
export async function absencesBetween(
	start: Temporal.PlainDate,
	end: Temporal.PlainDate,
	tx?: Transaction,
) {
	return (await collect(absences, { tx, start, end })).flat();
}
