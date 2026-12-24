import { accessRules } from "#lib/access/extensions.ts";
import { searchSources } from "#lib/search/extensions.ts";
import { type AccessRule, rows } from "#lib/server/access/rules.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import type { purchasingSubjects } from "../activity.ts";
import { purchaseRecords } from "./list-sql.ts";
import { purchaseOrder, supplier } from "./schema.ts";

/** Buying is the office's: what things cost is no business of an engineer or a customer. */
const access = {
	purchase_order: rows(purchaseOrder, purchaseOrder.id, { office: true }),
	supplier: rows(supplier, supplier.id, { office: true }),
} satisfies Record<keyof typeof purchasingSubjects, AccessRule>;

export default defineServerModule("purchasing", [
	contribute(searchSources, () => [
		{ section: "purchasing", subject: "purchase_order", records: purchaseRecords() },
	]),
	contribute(accessRules, () => access),
]);
