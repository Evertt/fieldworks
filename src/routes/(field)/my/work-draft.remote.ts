import * as v from "valibot";

import { proposeWorkDraft, workDraftTextLimit } from "#lib/orders/server/index.ts";
import { recordId, textMax } from "#lib/schema.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";

/** Command for its uncached POST. No query URL, offline retry or save. */
export const proposeWorkPerformed = forEngineers.command(
	v.strictObject({
		id: recordId(),
		customerId: recordId(),
		owner: v.pipe(v.string(), textMax(256)),
		text: v.pipe(v.string(), textMax(workDraftTextLimit), v.trim(), v.nonEmpty()),
	}),
	proposeWorkDraft,
);
