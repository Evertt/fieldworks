import { inTenant } from "#lib/server/auth/index.ts";
import { db, type Runner } from "#lib/server/db/index.ts";
import { companyDetails } from "#lib/server/db/schema.ts";

/** Public details, shared by every document. Never expose the tenant key. */
export async function letterhead(runner: Runner = db) {
	const [row] = await runner.select().from(companyDetails).where(inTenant(companyDetails));
	return {
		address: row?.address ?? null,
		phone: row?.phone ?? null,
		email: row?.email ?? null,
		website: row?.website ?? null,
		registration: row?.registration ?? null,
		vatNumber: row?.vatNumber ?? null,
		logo: row?.logo ?? null,
	};
}
