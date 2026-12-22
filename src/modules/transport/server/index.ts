/** The transport module's contributions to the core's hooks: who reads its records. */
import { accessRules } from "#lib/access/extensions.ts";
import { contribute, defineServerModule } from "#lib/server/extensions.ts";

import { transportAccess } from "./access.ts";

export default defineServerModule("transport", [contribute(accessRules, () => transportAccess)]);
