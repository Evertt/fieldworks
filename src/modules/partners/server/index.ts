import { accessRules } from "#lib/access/extensions.ts";
import { saving, hoursChanged } from "#lib/orders/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { partnerAccess } from "./access.ts";
import { sync, syncHours } from "./sync.ts";
export default defineServerModule("partners", [
	contribute(saving, sync),
	contribute(hoursChanged, syncHours),
	contribute(accessRules, () => partnerAccess),
]);
