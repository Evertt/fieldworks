import { rows } from "#lib/server/access/rules.ts";

import { partnership } from "./schema.ts";
export const partnerAccess = {
	partnership: rows(partnership, partnership.id, { office: true }, { change: "manager" }),
};
