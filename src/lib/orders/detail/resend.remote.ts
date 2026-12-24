import * as v from "valibot";

import { db } from "#lib/server/db/index.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { signedMail, signedMailFields } from "../server/signed-mail.ts";

export const resendSigned = forMembers.form(
	v.object(signedMailFields),
	async ({ id, mailCustomer, recipients }) => {
		await db.transaction((tx) => signedMail(tx, id, mailCustomer, recipients));
	},
);
