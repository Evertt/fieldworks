import * as v from "valibot";

import { hiddenInt, wholeIn, cents, id, optionalId, text, textMax } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { supplierCosts, save, remove } from "../server/supplier-costs.ts";
export const getSupplierCosts = forMembers.query(v.string(), supplierCosts);
export const saveSupplierCost = forMembers.form(
	v.object({
		number: text(),
		version: v.optional(hiddenInt()),
		id: optionalId(),
		reference: v.pipe(text(), textMax(100)),
		supplier: v.pipe(text(), textMax(200)),
		amount: v.pipe(cents(), wholeIn({ max: 9999999999, tooHigh: m.orders_supplier_cost_limit })),
	}),
	save,
);
export const deleteSupplierCost = forMembers.form(v.object({ id: id() }), async ({ id }) => {
	await remove(id);
});
