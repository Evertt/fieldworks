import * as v from "valibot";

import { proposeWorkDraft, serviceReport, workDraftTextLimit } from "#lib/orders/server/index.ts";
import { recordId, textMax } from "#lib/schema.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";

const visit = {
	id: recordId(),
	customerId: recordId(),
	owner: v.pipe(v.string(), textMax(256)),
};

/** Command for its uncached POST. No query URL, offline retry or save. */
export const proposeWorkPerformed = forEngineers.command(
	v.strictObject({
		...visit,
		text: v.pipe(v.string(), textMax(workDraftTextLimit), v.trim(), v.nonEmpty()),
	}),
	proposeWorkDraft,
);

/** A fresh snapshot only when requested. The editable work text stays on the device. */
export const prepareServiceReport = forEngineers.command(v.strictObject(visit), serviceReport);
