/** Who works on an order besides its engineer, set by the office on its page. */
import * as v from "valibot";

import { id } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { getOrder } from "../order.remote.ts";
import { setColleagues } from "../server/colleagues.ts";
import { orderCommitted } from "../server/hooks.ts";

export const setOrderColleagues = forMembers.form(
	v.object({ id: id(), engineerIds: v.optional(v.array(id()), []) }),
	async (input) => {
		const number = await setColleagues(input.id, input.engineerIds);
		void getOrder(number).refresh();
		orderCommitted({ number });
	},
);
