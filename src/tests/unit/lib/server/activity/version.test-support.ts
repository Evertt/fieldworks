import { versionsOf, type Versioned } from "#lib/server/activity/version.ts";
import { db } from "#lib/server/db/index.ts";
import type { Actor } from "#unit/lib/server/harness/actors.ts";
import { as } from "#unit/lib/server/harness/index.ts";

/** The version of a record of `actor`'s tenant now, as its edit form posts it. */
export const versionOf = async (actor: Actor, type: Versioned, id: number) =>
	String((await as(actor, () => versionsOf(db, type, [id]))).get(id));
