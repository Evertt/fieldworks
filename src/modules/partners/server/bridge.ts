/** The sole boundary between companies. No tenant id or mirror key comes from a form. */
import { and, eq } from "drizzle-orm";

import {
	asSystem,
	currentTenant,
	enabledModules,
	idInTenant,
	inTenant,
	tenantOf,
} from "#lib/server/auth/index.ts";
import type { Runner, Transaction } from "#lib/server/db/index.ts";
import { organization } from "#lib/server/db/schema.ts";
import { orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";

import { partnership, partnerShare } from "./schema.ts";

export type Partner = typeof partnership.$inferSelect;
export type Share = typeof partnerShare.$inferSelect;

async function across<T>(runner: Runner, id: string, work: () => Promise<T>) {
	const tenant = await tenantOf(id, { roles: [] }, runner);
	if (!tenant?.modules.includes("partners") || id === currentTenant().organizationId)
		throw new Refused(m.partnerships_missing());
	return asSystem(tenant, work);
}

/** Only an exact, enabled company code can receive a new invitation. */
export async function invite(
	tx: Transaction,
	code: string,
	receive: (id: string, name: string) => Promise<void>,
) {
	const [target] = await tx
		.select({ id: organization.id, name: organization.name })
		.from(organization)
		.where(eq(organization.slug, code));
	if (!target) throw new Refused(m.partnerships_missing());
	const { organizationId, name } = currentTenant();
	await across(tx, target.id, () => receive(organizationId, name));
	return target;
}

export async function localPartner(runner: Runner, id: number) {
	return orNotFound(
		await runner.query.partnership.findFirst({ where: idInTenant(partnership, id) }),
		m.common_error_not_found(),
	);
}

export async function withPartner<T>(
	runner: Runner,
	id: number,
	work: (other: Partner) => Promise<T>,
) {
	const local = await localPartner(runner, id);
	return across(runner, local.peer, async () => {
		const other = orNotFound(
			await runner.query.partnership.findFirst({
				where: and(
					inTenant(partnership),
					eq(partnership.key, local.key),
					eq(partnership.peer, local.organizationId),
				),
			}),
			m.common_error_not_found(),
		);
		const expected =
			local.state === "sent" ? "received" : local.state === "received" ? "sent" : local.state;
		if (other.state !== expected) throw new Refused(m.partnerships_invalid());
		return work(other);
	});
}

/** Follow only the same share, reversed, under the matching partnership. */
export function opposite<T>(
	runner: Runner,
	local: Share,
	work: (share: Share, partner: Partner) => Promise<T>,
) {
	if (local.organizationId !== currentTenant().organizationId)
		throw new Refused(m.partnerships_invalid());
	return withPartner(runner, local.partnerId, async (partner) => {
		const share = orNotFound(
			await runner.query.partnerShare.findFirst({
				where: and(
					inTenant(partnerShare),
					eq(partnerShare.partnerId, partner.id),
					eq(partnerShare.key, local.key),
					eq(partnerShare.incoming, !local.incoming),
				),
			}),
			m.common_error_not_found(),
		);
		return work(share, partner);
	});
}

/** A peer switching off must never prevent this office working on its own order. */
export async function connected(tx: Transaction, row: Share) {
	const partner = await localPartner(tx, row.partnerId);
	return (await enabledModules(tx, partner.peer)).includes("partners");
}
