import * as v from "valibot";

import { listLimits } from "#lib/components/data-table/list-definition.ts";
import { searchRecords } from "#lib/search/server/search.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

/** The tenant's records that hold every word of the search, by kind (see `searchRecords()`). */
export const findRecords = forMembers.query(
	v.pipe(v.string(), v.maxLength(listLimits.search)),
	searchRecords,
);
