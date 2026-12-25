import * as v from "valibot";

import { date, optionalDate, optionalId, recordId, time } from "#lib/schema.ts";

/** Who does an order and when: the fields of the schedule dialog and of a drag and drop move. */
export const scheduleFields = {
	engineerId: optionalId(),
	day: date(),
	time: time(),
	/** The last day of a job of several; empty for one of a day. Without it, it keeps its length. */
	until: v.optional(optionalDate()),
};

/** A drag and drop move, sent as a command: ids are numbers, `null` for unassigned. */
export const moveFields = {
	id: recordId(),
	engineerId: v.nullable(recordId()),
	day: date(),
	time: time(),
};
