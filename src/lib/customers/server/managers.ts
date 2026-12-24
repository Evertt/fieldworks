import { and, asc, eq } from "drizzle-orm";

import { officeRoles, parseRoles } from "#lib/auth/roles.ts";
import { currentTenant, inTenant, tenantJoin } from "#lib/server/auth/index.ts";
import { db, type Runner, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { customerManager, member, user } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";

function office({ role }: { role: string }) {
	const roles = parseRoles(role);
	return officeRoles.some((r) => roles.includes(r));
}

async function staff(tx: Runner) {
	const people = await tx
		.select({ id: member.id, name: user.name, email: user.email, role: member.role })
		.from(member)
		.innerJoin(user, eq(member.userId, user.id))
		.where(inTenant(member))
		.orderBy(asc(user.name), asc(user.email));
	return people.filter(office);
}

export async function managerOptions() {
	const people = await staff(db);
	const byName = Map.groupBy(people, (p) => p.name);
	return people.map((p) => ({
		value: p.id,
		label: byName.get(p.name)!.length > 1 ? p.name + " · " + p.email : p.name,
	}));
}

/** Recheck office membership on reads too. A demotion must immediately remove someone from the list. */
export async function managersOf(ids?: number[]) {
	const rows = await db
		.select({
			customerId: customerManager.customerId,
			id: member.id,
			role: member.role,
			userId: member.userId,
			name: user.name,
		})
		.from(customerManager)
		.innerJoin(...tenantJoin(member, customerManager.memberId))
		.innerJoin(user, eq(member.userId, user.id))
		.where(
			and(inTenant(customerManager), ids ? inList(customerManager.customerId, ids) : undefined),
		);
	const me = currentTenant().user.id;
	return new Map(
		rows
			.filter(office)
			.map((r) => [r.customerId, { id: r.id, name: r.name, mine: r.userId === me }]),
	);
}

/** Omission is an older client's edit. Only an explicit empty field clears the assignment. */
export async function assignManager(
	tx: Transaction,
	customerId: number,
	memberId: string | null | undefined,
) {
	if (memberId === undefined) return;
	const people = await staff(tx);
	const next = people.find((p) => p.id === memberId);
	if (memberId !== null && !next)
		throw new Refused({ path: ["managerId"], message: m.customers_manager_invalid() });
	const scope = and(inTenant(customerManager), eq(customerManager.customerId, customerId));
	const existing = await tx.query.customerManager.findFirst({ where: scope });
	if ((existing?.memberId ?? null) === memberId) return;
	const previous = people.find((p) => p.id === existing?.memberId);
	if (next) {
		await tx
			.insert(customerManager)
			.values({ organizationId: currentTenant().organizationId, customerId, memberId: next.id })
			.onConflictDoUpdate({
				target: [customerManager.organizationId, customerManager.customerId],
				set: { memberId: next.id },
			});
	} else await tx.delete(customerManager).where(scope);
	return { before: previous?.name ?? null, after: next?.name ?? null };
}
