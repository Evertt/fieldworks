import * as v from "valibot";

import { id, omittableText, recordId, text } from "#lib/schema.ts";

import { decisions } from "./model.ts";
import { query, form, command, forManagers } from "./remote-functions.ts";
import { card } from "./server/card.ts";
import { companies, decide, request } from "./server/companies.ts";
import { choosePhoto } from "./server/photos.ts";
import { complete, saveNote, send, withdraw } from "./server/shares.ts";

export const getCompanies = forManagers.query(async () => companies());
export const requestPartner = forManagers.form(v.object({ code: text() }), async ({ code }) =>
	request(code),
);
export const decidePartner = forManagers.form(
	v.object({ id: id(), action: v.picklist(decisions) }),
	async ({ id, action }) => decide(id, action),
);

export const getShares = query(v.string(), async (number) => card(number));
export const sendOrder = form(
	v.object({ orderId: id(), partnerId: id(), message: omittableText(1000) }),
	async ({ orderId, partnerId, message }) => send(orderId, partnerId, message),
);
export const withdrawOrder = form(v.object({ id: id() }), async ({ id }) => withdraw(id));
export const partnerNote = form(
	v.object({ id: id(), note: omittableText(3000) }),
	async ({ id, note }) => saveNote(id, note),
);
export const selectPartnerPhoto = form(
	v.object({ id: id(), photoId: id(), action: v.picklist(["share", "remove"]) }),
	async ({ id, photoId, action }) => choosePhoto(id, photoId, action === "share"),
);
export const finishOrder = command(recordId(), async (id) => complete(id));
