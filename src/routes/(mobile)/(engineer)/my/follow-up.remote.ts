import * as v from "valibot";

import { orderPriorities, orderTypes } from "#lib/models.ts";
import { createFollowUp, followUpOptions } from "#lib/orders/server/index.ts";
import { date, id, wholeIn, recordId, text, textMax, time } from "#lib/schema.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";

import { getMyWork } from "./engineer.remote.ts";
const kinds = v.picklist(["order", "unit"]);

export const getFollowUpOptions = forEngineers.query(
	v.object({
		kind: kinds,
		id: recordId(),
		sourceOrderId: v.optional(recordId()),
		pointId: v.optional(recordId()),
	}),
	followUpOptions,
);

export const followUp = forEngineers.form(
	v.object({
		id: id(),
		kind: kinds,
		clientKey: v.optional(v.pipe(v.string(), v.uuid())),
		sourceOrderId: v.optional(id()),
		pointId: v.optional(id()),
		customerId: v.optional(id()),
		siteId: v.optional(id()),
		photoIds: v.optional(v.array(id())),
		materialIds: v.optional(v.array(id())),
		type: v.picklist(orderTypes),
		estimatedMinutes: v.optional(wholeIn({ min: 1, max: 1440 })),
		priority: v.optional(v.union([v.literal(""), v.picklist(orderPriorities)])),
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
