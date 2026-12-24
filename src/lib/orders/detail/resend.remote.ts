import * as v from "valibot";

import { forMembers } from "#lib/server/remote-functions.ts";

import { resendWorkOrder, signedMailFields } from "../server/signed-mail.ts";

export const resendSigned = forMembers.form(
	v.object(signedMailFields),
	async ({ id, mailCustomer, recipients }) => {
		await resendWorkOrder(id, mailCustomer, recipients);
	},
);
