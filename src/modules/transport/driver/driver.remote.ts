/**
 * The driver's app in the engineer portal (`/transport/driver`): their trips of today, "Aangekomen"
 * at a stop, and the proof of delivery. Only drivers (engineers) of a tenant with the module.
 */
import * as v from "valibot";

import { recordId } from "#lib/schema.ts";

import { forDrivers } from "../remote-functions.ts";
import { arrive, myTrips, signDelivery } from "../server/driver.ts";

export const getMyTrips = forDrivers.query(async () => myTrips());

export const arriveAtStop = forDrivers.command(recordId(), async (stopId) => {
	await arrive(stopId);
});

export const signProofOfDelivery = forDrivers.command(
	v.object({
		stopId: recordId(),
		name: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(120)),
		signature: v.pipe(v.string(), v.startsWith("data:image/png;base64,"), v.maxLength(400_000)),
	}),
	async (input) => {
		await signDelivery(input);
	},
);
