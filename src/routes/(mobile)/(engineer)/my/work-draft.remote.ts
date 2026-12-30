import * as v from "valibot";

import {
	proposeWorkDraft,
	recordReportTrialEvent,
	serviceReport,
	workDraftTextLimit,
} from "#lib/orders/server/index.ts";
import { recordId, textMax, wholeIn } from "#lib/schema.ts";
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
		pilot: v.optional(v.union([v.literal("full"), v.literal(true)])),
		text: v.pipe(v.string(), textMax(workDraftTextLimit), v.trim(), v.nonEmpty()),
	}),
	proposeWorkDraft,
);

/** A fresh snapshot only when requested. The editable work text stays on the device. */
export const prepareServiceReport = forEngineers.command(v.strictObject(visit), serviceReport);

export const recordReportTrial = forEngineers.command(
	v.strictObject({
		...visit,
		event: v.picklist(["dismissed", "applied", "saved"]),
		mode: v.picklist(["manual", "assisted", "edited", "fallback"]),
		seconds: wholeIn({ max: 3600 }),
	}),
	recordReportTrialEvent,
);
