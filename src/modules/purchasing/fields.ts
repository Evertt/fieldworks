import * as v from "valibot";

import {
	cents,
	hiddenInt,
	email,
	id,
	numberIn,
	optionalDate,
	optionalId,
	optionalText,
	text,
	textMax,
} from "#lib/schema.ts";

/** The most lines a purchase order has. */
export const MAX_LINES = 50;

const quantity = () =>
	numberIn({ above: true, max: 1_000_000, message: m.purchasing_quantity_invalid });

export const purchaseFields = v.object({
	/** The draft it changes; a new one without. */
	id: optionalId(),
	revision: v.optional(hiddenInt()),
	supplierId: id(m.purchasing_supplier_required),
	expectedOn: optionalDate(),
	reference: optionalText(120),
	remarks: optionalText(2000),
	lines: v.pipe(
		v.array(
			v.object({
				materialId: id(),
				quantity: quantity(),
				unitCost: v.pipe(
					numberIn({}),
					v.check((value) => Math.round(value * 100) / 100 === value, m.purchasing_precision),
					cents(),
				),
			}),
		),
		v.minLength(1, m.purchasing_lines_required),
		v.maxLength(MAX_LINES),
	),
});
export type PurchaseInput = v.InferOutput<typeof purchaseFields>;

export const receiptFields = v.object({
	id: id(),
	revision: hiddenInt(),
	locationId: v.optional(optionalId(), ""),
	lines: v.pipe(
		v.array(
			v.object({
				lineId: id(),
				quantity: numberIn({ min: 0, max: 1_000_000, message: m.purchasing_quantity_invalid }),
			}),
		),
		v.maxLength(MAX_LINES),
	),
});
export type ReceiptInput = v.InferOutput<typeof receiptFields>;

export const supplierFields = v.object({
	id: optionalId(),
	revision: v.optional(hiddenInt()),
	name: v.pipe(text(), textMax(200)),
	contactName: optionalText(200),
	email: v.union([v.literal(""), email()]),
	phone: optionalText(50),
	address: optionalText(200),
	postalCode: optionalText(20),
	city: optionalText(100),
	remarks: optionalText(2000),
});
export type SupplierInput = v.InferOutput<typeof supplierFields>;
