import * as v from "valibot";

import { orderTypes } from "#lib/models.ts";
import { createFollowUp } from "#lib/orders/server/index.ts";
import { date, id, text, textMax, time } from "#lib/schema.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";

import { getMyWork } from "./engineer.remote.ts";
export const followUp = forEngineers.form(
	v.object({
		id: id(),
		kind: v.picklist(["order", "unit"]),
		type: v.picklist(orderTypes),
		description: v.pipe(text(m.orders_description_required), textMax(2000)),
		day: v.optional(date()),
		time: v.optional(time()),
	}),
	async (input) => {
		const result = await createFollowUp(input);
		if (input.day) void getMyWork().refresh();
		return result.number;
	},
);
