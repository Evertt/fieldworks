import * as v from "valibot";

import { currentDay } from "#lib/dates.ts";
import type { Journey } from "#lib/orders/index.ts";
import {
	findEngineerOrder,
	journeyDetails,
	travelPins,
	proposeJourney,
	estimatesEnabled,
} from "#lib/orders/server/index.ts";
import { id, recordId, textMax } from "#lib/schema.ts";
import { noteOwner } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { readDepots } from "#lib/server/depots.ts";
import { collect } from "#lib/server/extensions.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";
import { routeEndpoints } from "#lib/shells/engineer/extensions.ts";

/** Optional, fresh when the time sheet opens. No private addresses or coordinates in the draft. */
export const getMyJourney = forEngineers.query(id(), async (orderId): Promise<Journey> => {
	const job = await findEngineerOrder(db, { id: orderId }, "time");
	const day = currentDay();
	const [depots, links, { eligible, ...details }] = await Promise.all([
		readDepots(),
		collect(routeEndpoints, { orderId, day }),
		journeyDetails(job, day),
	]);
	return {
		day,
		estimates: eligible && estimatesEnabled(),
		...details,
		depots: depots.map(({ id, name, address }) => ({ id, name, address })),
		trip: links.find((link) => link !== null) ?? null,
	};
});

const visit = {
	owner: v.pipe(v.string(), textMax(256)),
	orderId: recordId(),
	day: v.instance(Temporal.PlainDate),
	siteId: recordId(),
};
/** One leg. A POST keeps the selection out of URLs and the phone's query cache. */
export const estimateJourney = forEngineers.command(
	v.union([
		v.strictObject({ ...visit, fromDepot: recordId() }),
		v.strictObject({ ...visit, previousSiteId: recordId() }),
		v.strictObject({ ...visit, toDepot: recordId() }),
	]),
	proposeJourney,
);

/** Only return authorized business pins. The phone never submits a location. */
export const travelPlaces = forEngineers.command(
	v.strictObject({
		owner: v.pipe(v.string(), textMax(256)),
		orderId: recordId(),
		action: v.picklist(["depart", "start"]),
	}),
	async ({ owner, orderId, action }) => {
		if (owner !== noteOwner() || !estimatesEnabled()) return [];
		const job = await findEngineerOrder(db, { id: orderId });
		if (
			action === "depart"
				? !["scheduled", "on_the_way"].includes(job.status)
				: !["on_the_way", "in_progress"].includes(job.status)
		)
			return [];
		return travelPins(job, action);
	},
);
