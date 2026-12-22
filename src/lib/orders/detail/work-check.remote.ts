/**
 * The work order check of a done order, on its page (see `../server/work-check.ts`), and the
 * follow-up order the planner creates from its proposal: any office member, as planning is.
 */
import * as v from "valibot";

import { orderPriorities } from "#lib/models.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { checkWorkOrder, createFollowUpOrder } from "../server/work-check.ts";

/** The check of the tenant's order `number` (a 404 for an unknown one, `null` for one not done). */
export const getWorkCheck = forMembers.query(v.string(), (number) => checkWorkOrder(number));

/** Creates the follow-up order of a done order: a repair quote for its customer and units. */
export const createFollowUp = forMembers.command(
	v.object({
		number: v.string(),
		description: v.string(),
		priority: v.picklist(orderPriorities),
	}),
	({ number, ...followUp }) => createFollowUpOrder(number, followUp),
);
