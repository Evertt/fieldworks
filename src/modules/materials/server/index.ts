/**
 * The materials module's contributions to core's orders (see `#lib/server/extensions.ts`): an
 * order's materials are a cost in its price (`orders.costs`), its lines and the stock that follows
 * its status are saved with it (`orders.saving`). A deleted material whose name is taken by now
 * doesn't come back (`undo.restoring`). What was used is on the order's work order
 * (`orders.workOrderParts`). With the condition module on, its materials are the
 * articles of the units' components (`condition.articles`). Its records' access rules are `access.ts`'s
 * (`access.rules`).
 */
import { and, eq } from "drizzle-orm";

import { accessRules } from "#lib/access/extensions.ts";
import { spreadsheets } from "#lib/imports/extensions.ts";
import { costs, saving, visitBlockers, workOrderParts } from "#lib/orders/extensions.ts";
import { searchSources } from "#lib/search/extensions.ts";
import { inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import type { Runner } from "#lib/server/db/index.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { restoring } from "#lib/undo/extensions.ts";
import { articles } from "#modules/condition/api/extensions.ts";
import { partsUsed } from "#modules/partners/api/extensions.ts";

import { formatQuantity } from "../display.ts";
import { materialAccess } from "./access.ts";
import { materialArticles } from "./articles.ts";
import { materialCosts } from "./costs.ts";
import { linesOf, saveOrderMaterials } from "./lines.ts";
import { materialSearch } from "./list-sql.ts";
import { loosePartsOn } from "./loose-parts.ts";
import { refuseTakenName } from "./materials.ts";
import { material, orderLine } from "./schema.ts";
import { materialSheet } from "./sheet.ts";
import { orderShortages } from "./stock.ts";

/**
 * What was used on an order, without what it cost: its materials, then the parts that aren't in the
 * catalogue (without a SKU).
 */
async function materialsUsed(runner: Runner, orderId: number) {
	const lines = await runner
		.select({
			name: material.name,
			sku: material.sku,
			unit: material.unit,
			quantity: orderLine.quantity,
		})
		.from(orderLine)
		.innerJoin(...tenantJoin(material, orderLine.materialId))
		.where(and(inTenant(orderLine), eq(orderLine.orderId, orderId)))
		.orderBy(orderLine.id);
	const loose = await loosePartsOn(orderId, runner);
	return [
		...lines,
		...loose.map(({ name, unit, quantity }) => ({ name, sku: "", unit, quantity })),
	];
}

export default defineServerModule("materials", [
	contribute(searchSources, () => [materialSearch()]),
	contribute(spreadsheets, async () => materialSheet),
	contribute(accessRules, () => materialAccess),
	contribute(restoring, refuseTakenName),
	contribute(costs, materialCosts),
	contribute(saving, saveOrderMaterials),
	contribute(visitBlockers, async ({ tx, orderId }) => {
		const lines = await linesOf(tx, orderId);
		const shortages = await orderShortages(tx, orderId, { status: "completed", lines });
		return shortages.map((message) => ({ section: "materials", message }));
	}),
	contribute(articles, materialArticles),
	contribute(partsUsed, ({ tx, orderId }) => materialsUsed(tx, orderId)),
	contribute(workOrderParts, async ({ orderId, runner }) => {
		const used = await materialsUsed(runner, orderId);
		if (!used.length) return [];
		const lines = used.map(({ name, sku, quantity, unit }) => ({
			text: sku ? `${name} (${sku})` : name,
			value: formatQuantity(quantity, unit),
		}));
		return [{ heading: m.materials_title(), lines }];
	}),
]);
