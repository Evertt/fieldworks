import * as v from "valibot";

import { hiddenInt, contactFields, optionalText } from "#lib/schema.ts";
import { forManagers, forAnyRole } from "#lib/server/remote-functions.ts";

import { companyForEdit, letterhead, updateCompany } from "./server/index.ts";

export const getCompany = forAnyRole.query(async () => letterhead());

export const editCompany = forManagers.query(async () => companyForEdit());
export const saveCompany = forManagers.form(
	v.object({
		version: v.optional(hiddenInt()),
		address: optionalText(240),
		phone: contactFields.contactPhone,
		email: v.pipe(
			contactFields.contactEmail,
			v.check((s) => !s || s.length <= 160, m.validation_email_invalid),
		),
		website: optionalText(120),
		registration: optionalText(48),
		vatNumber: optionalText(48),
		logo: v.optional(v.file()),
		remove: v.optional(v.boolean(), false),
	}),
	async (input) => {
		await updateCompany(input);
		void getCompany().refresh();
		void editCompany().refresh();
	},
);
