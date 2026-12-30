import { accessRules } from "#lib/access/extensions.ts";
import { hoursChanged, saved } from "#lib/orders/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { partnerAccess } from "./access.ts";
import { sync, syncHours } from "./sync.ts";
export default defineServerModule("partners", [
	// Once the others have saved: a finished job's parts are taken here, once.
	contribute(saved, sync),
	contribute(hoursChanged, syncHours),
	contribute(accessRules, () => partnerAccess),
]);
