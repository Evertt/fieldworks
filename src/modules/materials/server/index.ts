/**
 * The materials module's contributions to core's orders (see `#lib/server/extensions.ts`): an
 * order's materials are a cost in its price (`orders.costs`), its lines and the stock that follows
 * its status are saved with it (`orders.saving`). A deleted material whose name is taken by now
 * doesn't come back (`undo.restoring`). With the condition module on, its materials are the
 * articles of the units' components (`condition.articles`). Its records' access rules are `access.ts`'s
 * (`access.rules`).
 */
import { accessRules } from "#lib/access/extensions.ts";
import { spreadsheets } from "#lib/imports/extensions.ts";
import { costs, saving } from "#lib/orders/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";
import { restoring } from "#lib/undo/extensions.ts";
import { articles } from "#modules/condition/api/extensions.ts";

import { materialAccess } from "./access.ts";
import { materialArticles } from "./articles.ts";
import { materialCosts } from "./costs.ts";
import { saveOrderMaterials } from "./lines.ts";
import { refuseTakenName } from "./materials.ts";
import { materialSheet } from "./sheet.ts";

export default defineServerModule("materials", [
	contribute(spreadsheets, async () => materialSheet),
	contribute(accessRules, () => materialAccess),
	contribute(restoring, refuseTakenName),
	contribute(costs, materialCosts),
	contribute(saving, saveOrderMaterials),
	contribute(articles, materialArticles),
]);
