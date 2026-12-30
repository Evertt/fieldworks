/**
 * What was done before for the customer of one of the engineer's orders, by anyone: a list and each
 * order of it (`#lib/orders/server/earlier.ts`), only to read and without prices.
 */
import * as v from "valibot";

import { earlierOrder, earlierOrders } from "#lib/orders/server/index.ts";
import { recordId } from "#lib/schema.ts";
import { forEngineers } from "#lib/server/remote-functions.ts";

/** The done orders for the customer of the engineer's order `number`, a page at a time. */
export const getEarlierOrders = forEngineers.query(
	v.object({ number: v.string(), before: v.optional(recordId()) }),
	({ number, before }) => earlierOrders(number, before),
);

/** One of them, by its own number (`earlier`). */
export const getEarlierOrder = forEngineers.query(
	v.object({ number: v.string(), earlier: v.string() }),
	({ number, earlier }) => earlierOrder(number, earlier),
);
