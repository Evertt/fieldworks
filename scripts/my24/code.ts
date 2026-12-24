import { sequenceStart } from "../../src/lib/numbering.ts";
import { invoiceNumberFormat } from "../../src/modules/invoices/model.ts";
import { purchaseNumbering } from "../../src/modules/purchasing/model.ts";
import { numbering } from "../../src/modules/quotations/model.ts";

const identifiers = {
	customer: { format: "customer", reserved: ["new"] },
	order: { format: "order", reserved: ["new", "statistics", "calendar", "scan"] },
	invoice: { format: invoiceNumberFormat, reserved: ["new", "settings", "credit-notes"] },
	purchase: { format: purchaseNumbering, reserved: ["sales", "suppliers"] },
	quotation: { format: numbering, reserved: [] },
} as const;

/** One path segment across every shell. Match the substring SQLite casts in nextNumber,
 * leaving at least a full decimal digit of headroom for future allocations. */
export function importCode(raw: string, kind: keyof typeof identifiers) {
	const { format, reserved } = identifiers[kind];
	if (
		!raw ||
		raw.length > 255 ||
		raw !== raw.trim() ||
		/[/?#%\\\p{Cc}\p{Cs}]/u.test(raw) ||
		raw === "." ||
		raw === ".." ||
		reserved.some((name) => name === raw.toLowerCase())
	)
		throw Error("unsafe " + kind + " identifier");
	const digits =
		format === "order"
			? raw.match(/\d+$/)?.[0]
			: Array.from(raw)
					.slice(sequenceStart(format) - 1)
					.join("")
					.match(/^ *[+-]?(\d+)/)?.[1];
	if (Number(digits ?? 0) >= 1e15) throw Error(kind + " sequence outside safe range");
	return raw;
}
