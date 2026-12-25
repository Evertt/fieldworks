import * as v from "valibot";

import { hiddenInt } from "#lib/schema.ts";
import { forMembers } from "#lib/server/remote-functions.ts";

import { resendWorkOrder, signedMailFields } from "../server/signed-mail.ts";

/** Mails the work order as the office saw it: refused if the order changed since. */
export const resendSigned = forMembers.form(
	v.object({ ...signedMailFields, version: hiddenInt() }),
	({ version, ...mail }) => resendWorkOrder(mail, version),
);
