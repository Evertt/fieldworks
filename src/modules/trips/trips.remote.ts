import * as v from "valibot";

import { id } from "#lib/schema.ts";

import { query, field, form } from "./remote-functions.ts";
import { board, choices } from "./server/read.ts";
import { tripSchema, create, offer, withdraw, close, accept } from "./server/write.ts";
export const getTrips = query(async () => ({ trips: await board(false), orders: await choices() }));
export const myTrips = field.query(async () => board(true));
export const createTrip = form(tripSchema, async (input) => create(input));
const ref = v.object({ id: id() });
export const closeTrip = form(ref, async (input) => close(input.id));
export const acceptOffer = form(ref, async (input) => accept(input.id));
export const offerHelp = field.form(v.object({ id: id(), window: v.string() }), async (input) =>
	offer(input.id, input.window),
);
export const withdrawOffer = field.form(ref, async (input) => withdraw(input.id));
