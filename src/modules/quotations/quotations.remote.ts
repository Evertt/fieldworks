import * as v from "valibot";

import { id, recordId } from "#lib/schema.ts";

import { decision, draft } from "./fields.ts";
import { form, query, portal } from "./remote-functions.ts";
import { save, publish, decide, office, offers } from "./server/offers.ts";
export const getQuotations = query(office);
export const getQuotationForOrder = query(
	recordId(),
	async (id) => (await offers(false, id))[0] ?? null,
);
export const getMyQuotations = portal.query(async () => offers(true));
export const saveQuotation = form(draft, async (input) => save(input));
export const sendQuotation = form(v.object({ id: id() }), async ({ id }) => publish(id));
export const decideQuotation = portal.form(decision, async (input) => decide(input));
