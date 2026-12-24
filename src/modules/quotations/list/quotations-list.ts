import {
	code,
	dateRange,
	defineList,
	moneyRange,
	oneOf,
} from "#lib/components/data-table/list-definition.ts";

/** The states a quotation's last version can be in, in the order they follow each other. */
export const listStates = ["draft", "sent", "expired", "accepted", "rejected"] as const;

/** The quotations, each by its last version, the newest first, e.g. `?state=sent&total=500..`. */
export const quotationsList = defineList({
	columns: {
		number: { sort: true },
		title: { sort: true },
		customer: { sort: true, group: true, filter: code },
		state: { sort: true, group: true, filter: oneOf(listStates) },
		expires: { sort: true, filter: dateRange },
		total: { sort: true, filter: moneyRange },
	},
	defaults: { sort: [{ id: "number", desc: true }] },
});
