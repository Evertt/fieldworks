import { defineList } from "#lib/components/data-table/list-definition.ts";

/** The suppliers, by name: few enough to search and sort in the browser. */
export const suppliersList = defineList({
	mode: "client",
	columns: {
		name: { sort: true },
		contactName: { param: "contact", sort: true },
		email: { sort: true },
		phone: {},
		orders: { sort: true },
	},
	defaults: { sort: [{ id: "name", desc: false }] },
});
