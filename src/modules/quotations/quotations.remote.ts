import * as v from "valibot";

import { id, recordId } from "#lib/schema.ts";

import { decision, draft } from "./fields.ts";
import { form, query, portal } from "./remote-functions.ts";
import {
	choices,
	customerOffer,
	decide,
	earlierOffers,
	office,
	offers,
	openOffers,
	publish,
	save,
} from "./server/offers.ts";
/** What the editor chooses from: the customers and the catalogue. */
export const getQuotationChoices = query(choices);
export const getQuotation = query(v.pipe(v.string(), v.nonEmpty()), async (number) =>
	office(number),
);
export const getQuotationForOrder = query(recordId(), async (id) => (await offers(id))[0] ?? null);
/** The customer's offers that await an answer, whole. */
export const getMyQuotations = portal.query(openOffers);
/** One of the customer's offers, by id. */
export const getMyQuotation = portal.query(recordId(), async (id) => customerOffer(id));
/** A page of their other offers, in brief. */
export const getEarlierQuotations = portal.query(
	v.object({ before: v.optional(recordId()) }),
	async ({ before }) => earlierOffers(before),
);
export const saveQuotation = form(draft, async (input) => save(input));
export const sendQuotation = form(v.object({ id: id() }), async ({ id }) => publish(id));
export const decideQuotation = portal.form(decision, async (input) => decide(input));
