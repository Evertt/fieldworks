import { customerSubject } from "#lib/activity/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant } from "#lib/server/auth/index.ts";
import type { Transaction } from "#lib/server/db/index.ts";
import { customer, customerSite } from "#lib/server/db/schema.ts";
import { nextNumber } from "#lib/server/numbering.ts";
import { orNotFound } from "#lib/server/records.ts";

type Address = Pick<
	typeof customerSite.$inferSelect,
	"name" | "address" | "postalCode" | "city" | "country"
>;

/** Start a local customer record with its first work address. */
export async function importCustomer(
	tx: Transaction,
	input: Pick<
		typeof customer.$inferSelect,
		"name" | "city" | "country" | "phone" | "contactName" | "email"
	>,
	site: Address,
) {
	const { organizationId } = currentTenant();
	const code = await nextNumber(tx, "customer");
	const [owner] = await tx
		.insert(customer)
		.values({ ...input, code, organizationId, segment: "small_business" })
		.returning();
	await recordActivity(tx, { action: "created", subject: customerSubject(owner) });
	return { customerId: owner.id, siteId: await importSite(tx, owner.id, site) };
}

export async function importSite(tx: Transaction, customerId: number, site: Address) {
	const { organizationId } = currentTenant();
	const owner = orNotFound(
		await tx.query.customer.findFirst({ where: idInTenant(customer, customerId) }),
		m.customers_not_found(),
	);
	const [created] = await tx
		.insert(customerSite)
		.values({ ...site, customerId, organizationId })
		.returning();
	await recordActivity(tx, {
		action: "created",
		subject: { type: "site", id: created.id, label: created.name },
		parent: customerSubject(owner),
	});
	return created.id;
}
