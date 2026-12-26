import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { customerSubject } from "#lib/activity/index.ts";
import type { Destination } from "#lib/imports/extensions.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { customer, customerSite } from "#lib/server/db/schema.ts";

import { importSite } from "./import.ts";
import { customerByCode } from "./lookup.ts";
import { placeAfter } from "./sites.ts";

export const customerSheet: Destination = {
	key: "customers",
	label: m.customers_title,
	headers: [
		"code",
		"name",
		"contact",
		"phone",
		"email",
		"site",
		"address",
		"postal",
		"city",
		"country",
	],
	check(tx) {
		const { organizationId } = currentTenant();
		const seen = new Map<string, { signature: string; sites: Set<string>; id?: number }>();
		return async (r) => {
			if (!r.name || !r.site || !r.city || !r.country) return m.settings_csv_required();
			if (r.email && !v.EMAIL_REGEX.test(r.email)) return m.validation_email_invalid();
			const code = r.code;
			const fields = { name: r.name, contactName: r.contact, phone: r.phone, email: r.email };
			const signature = JSON.stringify(fields);
			const first = !seen.has(code);
			const group = seen.get(code) ?? { signature, sites: new Set<string>(), id: undefined };
			if (group.signature !== signature || group.sites.has(r.site))
				return m.settings_csv_duplicate();
			group.sites.add(r.site);
			seen.set(code, group);
			const [owner] = await tx.select().from(customer).where(customerByCode.where(code));
			const matches = owner
				? await tx
						.select()
						.from(customerSite)
						.where(
							and(
								inTenant(customerSite),
								eq(customerSite.customerId, owner.id),
								eq(customerSite.name, r.site),
							),
						)
				: [];
			if (matches.length > 1) return m.settings_csv_duplicate();
			const [site] = matches;
			const place = { city: r.city, country: r.country };
			const data = { ...fields, ...place };
			const address = { ...place, name: r.site, address: r.address, postalCode: r.postal };
			return {
				existing: !!owner,
				apply: async () => {
					if (first) {
						if (owner) {
							group.id = owner.id;
							await tx.update(customer).set(data).where(idInTenant(customer, owner.id));
							await recordActivity(tx, {
								action: "updated",
								subject: customerSubject({ ...owner, ...data }),
								before: owner,
								after: data,
							});
						} else {
							const [added] = await tx
								.insert(customer)
								.values({ ...data, organizationId, code, segment: "small_business" })
								.returning();
							group.id = added.id;
							await recordActivity(tx, { action: "created", subject: customerSubject(added) });
						}
					}
					if (site && owner) {
						const moved = { ...address, ...placeAfter(site, address) };
						await tx.update(customerSite).set(moved).where(idInTenant(customerSite, site.id));
						await recordActivity(tx, {
							action: "updated",
							subject: { type: "site", id: site.id, label: site.name },
							parent: customerSubject(owner),
							before: site,
							after: moved,
						});
					} else await importSite(tx, group.id!, address);
				},
			};
		};
	},
};
