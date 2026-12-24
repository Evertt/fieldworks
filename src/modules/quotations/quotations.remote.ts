import * as v from "valibot";

import { id, recordId } from "#lib/schema.ts";

import { decision, draft } from "./fields.ts";
import { form, query, portal } from "./remote-functions.ts";
import {
	choices,
	customerOffers,
	decide,
	list,
	office,
	offers,
	publish,
	save,
} from "./server/offers.ts";
/** What the editor chooses from: the customers and the catalogue. */
export const getQuotationChoices = query(choices);
export const getQuotationList = query(list);
export const getQuotation = query(v.pipe(v.string(), v.nonEmpty()), async (number) =>
	office(number),
);
export const getQuotationForOrder = query(recordId(), async (id) => (await offers(id))[0] ?? null);
export const getMyQuotations = portal.query(customerOffers);
export const saveQuotation = form(draft, async (input) => save(input));
export const sendQuotation = form(v.object({ id: id() }), async ({ id }) => publish(id));
export const decideQuotation = portal.form(decision, async (input) => decide(input));
