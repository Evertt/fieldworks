import * as v from "valibot";

import {
	cents,
	customerCode,
	hiddenInt,
	optionalId,
	optionalNumber,
	year,
	yearBounds,
} from "#lib/schema.ts";
import { forManagers, forMembers } from "#lib/server/remote-functions.ts";

import { forecast, saveLimit } from "./server/budget.ts";

export const getBudget = forMembers.query(
	v.object({ year: year(), code: v.nullable(customerCode()) }),
	forecast,
);
const amount = () => v.pipe(cents(), v.maxValue(Number.MAX_SAFE_INTEGER));
export const saveBudget = forManagers.form(
	v.object({
		version: v.optional(hiddenInt()),
		year: hiddenInt(yearBounds),
		customerId: optionalId(),
		amount: optionalNumber(amount()),
		maintenance: v.optional(amount(), 0),
	}),
	async (input) => {
		const scope = await saveLimit(input);
		void getBudget(scope).refresh();
		if (scope.code !== null) void getBudget({ year: scope.year, code: null }).refresh();
	},
);
