import type { LoggedType } from "#lib/activity/index.ts";
import { defineList, oneOf } from "#lib/components/data-table/list-definition.ts";

export const kinds = [
	"order",
	"equipment",
	"customer",
	"engineer",
	"contract",
	"material",
	"equipment_category",
	"shop_category",
] as const satisfies readonly LoggedType[];

export const deletedList = defineList({
	columns: {
		kind: { filter: oneOf(kinds) },
		name: { sort: true },
		by: {},
		deletedOn: { sort: true },
		keptUntil: { sort: true },
	},
	defaults: { sort: [{ id: "deletedOn", desc: true }] },
});
