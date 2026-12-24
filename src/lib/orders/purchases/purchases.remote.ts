import * as v from "valibot";

import { cents, id, optionalId, text, textMax } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { purchases, save, remove } from "../server/purchases.ts";
export const getPurchases = forMembers.query(v.string(), purchases);
export const savePurchase = forMembers.form(
	v.object({
		number: text(),
		id: optionalId(),
		reference: v.pipe(text(), textMax(100)),
		supplier: v.pipe(text(), textMax(200)),
		amount: v.pipe(cents(), v.maxValue(9999999999)),
	}),
	save,
);
export const deletePurchase = forMembers.form(v.object({ id: id() }), async ({ id }) => {
	await remove(id);
});
