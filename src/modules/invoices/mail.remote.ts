import * as v from "valibot";

import { id, recordId } from "#lib/schema.ts";

import { form, portal } from "./remote-functions.ts";
import { refreshInvoice } from "./server/invoice-refresh.ts";
import { emailInvoice, sharedInvoices, sharedInvoice } from "./server/mail.ts";
export const sendInvoice = form(v.object({ id: id() }), async ({ id }) =>
	refreshInvoice(await emailInvoice(id)),
);
export const getSharedInvoices = portal.query(sharedInvoices);
export const getSharedInvoice = portal.query(recordId(), sharedInvoice);
