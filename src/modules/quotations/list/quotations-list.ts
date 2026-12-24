import {
	code,
	dateRange,
	defineList,
	moneyRange,
	oneOf,
} from "#lib/components/data-table/list-definition.ts";
export const listStates = ["draft", "sent", "expired", "accepted", "rejected"] as const;
export const quotationsList = defineList({
	mode: "client",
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
