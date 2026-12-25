import type { SearchSource } from "#lib/search/extensions.ts";
import { customersRecords } from "#lib/server/lists/index.ts";

import { contractsList } from "../list/contracts-list.ts";
import { contract } from "./schema.ts";

/** The contracts in the office's search. */
export const contractSearch = (): SearchSource => ({
	section: "contracts",
	subject: "contract",
	list: contractsList,
	records: customersRecords(contract),
});
