import * as v from "valibot";

import { wholeIn, cents, id, optionalId, text, textMax } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { purchases, save, remove } from "../server/purchases.ts";
export const getPurchases = forMembers.query(v.string(), purchases);
export const savePurchase = forMembers.form(
	v.object({
		number: text(),
		id: optionalId(),
		reference: v.pipe(text(), textMax(100)),
		supplier: v.pipe(text(), textMax(200)),
		amount: v.pipe(cents(), wholeIn({ max: 9999999999, tooHigh: m.orders_purchase_limit })),
	}),
	save,
);
export const deletePurchase = forMembers.form(v.object({ id: id() }), async ({ id }) => {
	await remove(id);
});
