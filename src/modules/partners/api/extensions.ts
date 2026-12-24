import { defineCollector } from "#lib/extensions/define.ts";
import type { Transaction } from "#lib/server/db/index.ts";

import type { UsedPart } from "../model.ts";

/** The work record only. Supplier ids, prices and stock locations stay with the contractor. */
export const partsUsed = defineCollector<{ tx: Transaction; orderId: number }, UsedPart[]>(
	"partners.parts",
	{ onError: "fail" },
);
