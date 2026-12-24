/** Purchase orders and suppliers: any office member's, like the stock they fill. */
import * as v from "valibot";

import { hiddenInt, id, year } from "#lib/schema.ts";

import { purchaseFields, receiptFields, supplierFields } from "./fields.ts";
import { form, query } from "./remote-functions.ts";
import {
	cancelPurchase,
	materialSales,
	placePurchase,
	purchaseChoices,
	readPurchase,
	receivePurchase,
	savePurchase,
	toReorder,
} from "./server/purchases.ts";
import { saveSupplier, suppliers } from "./server/suppliers.ts";

export const getPurchase = query(v.string(), readPurchase);
export const getPurchaseChoices = query(purchaseChoices);
export const getToReorder = query(toReorder);
export const getMaterialSales = query(year(), materialSales);
export const getSuppliers = query(suppliers);

export const storePurchase = form(purchaseFields, async (input) => savePurchase(input));
export const orderPurchase = form(
	v.object({
		id: id(),
		version: hiddenInt(),
		supplierVersion: hiddenInt(),
		mail: v.optional(v.boolean(), false),
	}),
	async ({ id, version, supplierVersion, mail }) =>
		placePurchase(id, version, supplierVersion, mail),
);
export const receiveGoods = form(receiptFields, async (input) => receivePurchase(input));
export const callOffPurchase = form(
	v.object({ id: id(), version: hiddenInt() }),
	async ({ id, version }) => cancelPurchase(id, version),
);
export const storeSupplier = form(supplierFields, async (input) => saveSupplier(input));
