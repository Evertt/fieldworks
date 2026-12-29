import * as v from "valibot";

import { formatNumber } from "#lib/i18n/index.ts";
import { customerChannels, reportFaults, reportUrgencies } from "#lib/models.ts";
import { id, text } from "#lib/schema.ts";

/** The same field checks in the portal and on the server. Unit access stays server-side. */
export const reportSchema = v.object({
	unitId: id(m.client_report_unit_required),
	description: v.pipe(
		text(m.client_report_description_required),
		v.maxLength(2000, (issue) =>
			m.client_report_description_too_long({ max: formatNumber(issue.requirement) }),
		),
	),
	urgency: v.picklist(reportUrgencies, m.client_report_urgency_required),
	fault: v.optional(v.picklist(reportFaults)),
	via: v.optional(v.picklist(customerChannels)),
	photos: v.optional(v.array(v.file()), []),
});
