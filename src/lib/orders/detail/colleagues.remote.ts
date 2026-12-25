/** Who works on an order besides its engineer, set by the office on its page. */
import * as v from "valibot";

import { date, hiddenInt, id } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { getOrder } from "../order.remote.ts";
import { setColleagues } from "../server/colleagues.ts";
import { orderCommitted } from "../server/hooks.ts";
import { setWorkerDays } from "../server/work-days.ts";

export const setOrderColleagues = forMembers.form(
	v.object({
		id: id(),
		version: v.optional(hiddenInt()),
		engineerIds: v.optional(v.array(id()), []),
	}),
	async (input) => {
		const number = await setColleagues(input.id, input.engineerIds, input.version);
		void getOrder(number).refresh();
		orderCommitted({ number });
	},
);

/** Which days of a job of several each of its engineers works on it. */
export const setOrderDays = forMembers.form(
	v.object({
		id: id(),
		version: v.optional(hiddenInt()),
		days: v.array(v.object({ engineerId: id(), from: date(), until: date() })),
	}),
	async (input) => {
		const number = await setWorkerDays(input.id, input.days, input.version);
		void getOrder(number).refresh();
		orderCommitted({ number });
	},
);
