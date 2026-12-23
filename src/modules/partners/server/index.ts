import { accessRules } from "#lib/access/extensions.ts";
import { saving } from "#lib/orders/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { partnerAccess } from "./access.ts";
import { sync } from "./sync.ts";
export default defineServerModule("partners", [
	contribute(saving, sync),
	contribute(accessRules, () => partnerAccess),
]);
