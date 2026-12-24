/** Purchase orders and suppliers: any office member's, like the stock they fill. */
import * as v from "valibot";

import { hiddenInt, id, yearBounds } from "#lib/schema.ts";

import { purchaseFields, receiptFields, supplierFields } from "./fields.ts";
import { purchaseStatuses } from "./model.ts";
import { form, query } from "./remote-functions.ts";
import {
	cancelPurchase,
	listPurchases,
	materialSales,
	placePurchase,
	purchaseChoices,
	readPurchase,
	receivePurchase,
	savePurchase,
	toReorder,
} from "./server/purchases.ts";
import { saveSupplier, suppliers } from "./server/suppliers.ts";

export const getPurchases = query(v.array(v.picklist(purchaseStatuses)), listPurchases);
export const getPurchase = query(v.string(), readPurchase);
export const getPurchaseChoices = query(purchaseChoices);
export const getToReorder = query(toReorder);
export const getMaterialSales = query(
	v.pipe(v.number(), v.integer(), v.minValue(yearBounds.min), v.maxValue(yearBounds.max)),
	materialSales,
);
export const getSuppliers = query(suppliers);

export const storePurchase = form(purchaseFields, async (input) => savePurchase(input));
export const orderPurchase = form(
	v.object({
		id: id(),
		revision: hiddenInt(),
		supplierRevision: hiddenInt(),
		mail: v.optional(v.boolean(), false),
	}),
	async ({ id, revision, supplierRevision, mail }) =>
		placePurchase(id, revision, supplierRevision, mail),
);
export const receiveGoods = form(receiptFields, async (input) => receivePurchase(input));
export const callOffPurchase = form(
	v.object({ id: id(), revision: hiddenInt() }),
	async ({ id, revision }) => cancelPurchase(id, revision),
);
export const storeSupplier = form(supplierFields, async (input) => saveSupplier(input));
