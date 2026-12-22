/**
 * Customer service's "Recently deleted": the managers' list and actions (`#lib/undo/deleted`) in an
 * organization the client names. So all of it runs in `asDeveloperIn()`, which checks the developer
 * and answers a 404 for an organization that isn't there; the refreshes run after it.
 */
import { asc } from "drizzle-orm";
import * as v from "valibot";

import { text, textMax } from "#lib/schema.ts";
import { currentTenant } from "#lib/server/auth/index.ts";
import { asDeveloperIn } from "#lib/server/bug-reports/developers.ts";
import { db } from "#lib/server/db/index.ts";
import { organization } from "#lib/server/db/schema.ts";
import { nocase, refreshRequested } from "#lib/server/lists/index.ts";
import { forDevelopers } from "#lib/server/remote-functions.ts";
import { deletedList, REASON_MAX } from "#lib/undo/deleted/deleted-list.ts";
import {
	changeDeletions,
	deletedFacets,
	deletedRows,
	deletionTarget,
} from "#lib/undo/deleted/server/deleted.ts";

export const getOrganizations = forDevelopers.query(() =>
	db
		.select({ id: organization.id, name: organization.name, slug: organization.slug })
		.from(organization)
		.orderBy(asc(nocase(organization.name))),
);

export const getOrganization = forDevelopers.query(v.string(), (id) =>
	asDeveloperIn(id, () => {
		const { name, slug } = currentTenant();
		return { name, slug };
	}),
);

export const getDeletedOf = forDevelopers.query(
	v.object({ organization: v.string(), query: deletedList.query }),
	(asked) => asDeveloperIn(asked.organization, () => deletedRows(asked.query)),
);

export const getDeletedFacetsOf = forDevelopers.query(
	v.object({ organization: v.string(), where: deletedList.where }),
	(asked) => asDeveloperIn(asked.organization, () => deletedFacets(asked.where)),
);

const change = (action: "restore" | "erase") =>
	forDevelopers.command(
		v.object({
			organization: v.string(),
			target: deletionTarget,
			reason: v.pipe(text(m.settings_deleted_reason_required), textMax(REASON_MAX)),
		}),
		async ({ organization: id, target, reason }) => {
			const note = m.settings_deleted_support_note({ reason });
			const answer = await asDeveloperIn(id, () => changeDeletions(action, target, { note }));
			await refreshRequested(getDeletedOf, getDeletedFacetsOf);
			return answer;
		},
	);

export const restoreDeletedOf = change("restore");
export const eraseDeletedOf = change("erase");
