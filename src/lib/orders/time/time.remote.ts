/**
 * Registering time on an order, changing and deleting it, in both shells that show it: the office's
 * order page and the engineer portal's. Any member may call them (`forAnyRole`); which order or
 * entry they reach is the access registry's (see `../server/time.ts`), a 404 for anyone else's,
 * also by a tampered id. Neither keeps a list of queries to refresh, so each refreshes the page
 * it's sent from.
 */
import * as v from "valibot";

import { hiddenInt, id } from "#lib/schema.ts";
import { forAnyRole } from "#lib/server/remote-functions.ts";

import { orderCommitted } from "../server/hooks.ts";
import { removeTime, saveTime } from "../server/time.ts";
import { timeSchema } from "./time.ts";

export const saveOrderTime = forAnyRole.form(timeSchema, async (input) => {
	orderCommitted({ number: await saveTime(input) });
});

export const deleteOrderTime = forAnyRole.form(
	v.object({ id: id(), version: v.optional(hiddenInt()), laborBasis: v.optional(v.string()) }),
	async (input) => {
		orderCommitted({ number: await removeTime(input.id, input.version, input.laborBasis) });
	},
);
