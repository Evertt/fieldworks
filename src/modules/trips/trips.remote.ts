import * as v from "valibot";

import { id, recordId } from "#lib/schema.ts";
import { readDepots } from "#lib/server/depots.ts";

import { query, forEngineers, form } from "./remote-functions.ts";
import { board, choices, ownBoard } from "./server/read.ts";
import { tripSchema, create, offer, withdraw, close, accept } from "./server/write.ts";
/** The open and recent trips, or a page of the older ones (`before`: the last page's `older`). */
export const getTrips = query(v.object({ before: v.optional(recordId()) }), async ({ before }) =>
	board(before),
);
/** The appointments a new trip can stop at. */
export const getTripChoices = query(choices);
export const getTripDepots = query(async () =>
	(await readDepots()).map(({ id, name }) => ({ id, name })),
);
export const myTrips = forEngineers.query(ownBoard);
export const createTrip = form(tripSchema, async (input) => create(input));
const ref = v.object({ id: id() });
export const closeTrip = form(ref, async (input) => close(input.id));
export const acceptOffer = form(ref, async (input) => accept(input.id));
export const offerHelp = forEngineers.form(
	v.object({ id: id(), window: v.string() }),
	async (input) => offer(input.id, input.window),
);
export const withdrawOffer = forEngineers.form(ref, async (input) => withdraw(input.id));
