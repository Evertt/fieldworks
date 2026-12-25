/** The engineers in the office's search (`#lib/search/`): by what their list finds them by. */
import type { SearchSource } from "#lib/search/extensions.ts";
import { engineer } from "#lib/server/db/schema.ts";

import { engineersList } from "../list/engineers-list.ts";
import { engineerRecords } from "./records.ts";

export const engineerSearch = (): SearchSource => ({
	section: "engineers",
	subject: "engineer",
	list: engineersList,
	records: {
		...engineerRecords(),
		detail: engineer.email,
		search: [engineer.name, engineer.email, engineer.region],
	},
});
