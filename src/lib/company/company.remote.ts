import * as v from "valibot";

import { contactFields, optionalText } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { companyDetails } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";
import { forManagers, forAnyRole } from "#lib/server/remote-functions.ts";

import { letterhead } from "./server/index.ts";

export const getCompany = forAnyRole.query(async () => letterhead());

/** Use the same decoder as billing before accepting a logo into the shared letterhead. */
async function image(file: File) {
	try {
		if (file.size > 100000 || file.type !== "image/jpeg") throw new Error();
		const { PDFDocument } = await import("pdf-lib");
		const bytes = new Uint8Array(await file.arrayBuffer());
		const logo = await (await PDFDocument.create()).embedJpg(bytes);
		if (
			!logo.width ||
			!logo.height ||
			logo.width > 1600 ||
			logo.height > 1600 ||
			bytes.at(-2) !== 255 ||
			bytes.at(-1) !== 217
		)
			throw new Error();
		let binary = "";
		for (const byte of bytes) binary += String.fromCharCode(byte);
		return "data:image/jpeg;base64," + btoa(binary);
	} catch {
		throw new Refused({ path: ["logo"], message: m.settings_company_file() });
	}
}

export const saveCompany = forManagers.form(
	v.object({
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
	async ({ logo, remove, ...fields }) => {
		const { organizationId, name } = currentTenant();
		const upload = logo?.size ? await image(logo) : undefined;
		await db.transaction(async (tx) => {
			const before = await letterhead(tx);
			const after = { ...fields, logo: upload ?? (remove ? null : before.logo) };
			await tx
				.insert(companyDetails)
				.values({ organizationId, ...after })
				.onConflictDoUpdate({ target: companyDetails.organizationId, set: after });
			await recordActivity(tx, {
				action: "updated",
				subject: { type: "company", id: organizationId, label: name },
				before: upload && before.logo ? undefined : { ...before, logo: !!before.logo },
				after: { ...after, logo: !!after.logo },
			});
		});
		void getCompany().refresh();
	},
);
