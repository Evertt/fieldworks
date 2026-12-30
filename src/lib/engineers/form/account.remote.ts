import { invalid } from "@sveltejs/kit";
import { and, asc, eq, ne } from "drizzle-orm";
import * as v from "valibot";

import { isManager } from "#lib/auth/index.ts";
import { id, recordId } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant, idInTenant, inTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import { engineer, member, user } from "#lib/server/db/schema.ts";
import { afterCommit } from "#lib/server/db/serialize.ts";
import { orNotFound } from "#lib/server/records.ts";
import { forManagers, forMembers } from "#lib/server/remote-functions.ts";
import { endStreams } from "#lib/server/streams.ts";

/**
 * The user account an engineer signs in to the engineer portal with, and (for owners and admins)
 * the organization's members it can be linked to: those not linked to another engineer.
 */
export const getEngineerAccount = forMembers.query(recordId(), async (engineerId) => {
	const tenant = currentTenant();
	const found = orNotFound(
		await db.query.engineer.findFirst({
			columns: { id: true, userId: true },
			where: idInTenant(engineer, engineerId),
		}),
		m.engineers_not_found(),
	);

	const [members, taken] = await Promise.all([
		db
			.select({ userId: user.id, name: user.name, email: user.email, role: member.role })
			.from(member)
			.innerJoin(user, eq(member.userId, user.id))
			.where(eq(member.organizationId, tenant.organizationId))
			.orderBy(asc(user.name)),
		db
			.select({ userId: engineer.userId })
			.from(engineer)
			.where(and(inTenant(engineer), ne(engineer.id, found.id))),
	]);
	const linkedElsewhere = new Set(taken.map((row) => row.userId));
	return {
		linked: members.find((m) => m.userId === found.userId) ?? null,
		members: isManager(tenant.roles) ? members.filter((m) => !linkedElsewhere.has(m.userId)) : [],
	};
});

/** Links an engineer to a member's user account, or unlinks them (an empty `userId`). */
export const linkEngineerAccount = forManagers.form(
	v.object({ id: id(), userId: v.string() }),
	async (input, issue) => {
		const { organizationId } = currentTenant();
		const found = orNotFound(
			await db.query.engineer.findFirst({
				columns: { id: true, name: true, userId: true },
				where: idInTenant(engineer, input.id),
			}),
			m.engineers_not_found(),
		);

		const userId = input.userId || null;
		if (userId) {
			const [membership] = await db
				.select({ id: member.id })
				.from(member)
				.where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)));
			if (!membership) invalid(issue.userId(m.engineers_account_not_member()));
			const other = await db.query.engineer.findFirst({
				columns: { name: true },
				where: and(inTenant(engineer), eq(engineer.userId, userId), ne(engineer.id, found.id)),
			});
			if (other) invalid(issue.userId(m.engineers_account_taken({ name: other.name })));
		}
		await db.transaction(async (tx) => {
			await tx.update(engineer).set({ userId }).where(idInTenant(engineer, found.id));
			// The engineer portal is no longer the one's, and is the other's.
			afterCommit(() => {
				for (const id of [found.userId, userId]) if (id) endStreams({ organizationId, userId: id });
			});
			// The accounts by name (user ids mean nothing to a reader).
			const names = await accountNames(tx, [found.userId, userId]);
			await recordActivity(tx, {
				action: "updated",
				subject: { type: "engineer", id: found.id, label: found.name },
				before: { account: found.userId && names.get(found.userId) },
				after: { account: userId && names.get(userId) },
			});
		});
		void getEngineerAccount(found.id).refresh();
	},
);

/** The names and email addresses of these users, by id. */
async function accountNames(tx: Transaction, ids: (string | null)[]) {
	const wanted = ids.filter((id) => id !== null);
	if (!wanted.length) return new Map<string, string>();
	const found = await tx
		.select({ id: user.id, name: user.name, email: user.email })
		.from(user)
		.where(inList(user.id, wanted));
	return new Map(found.map((row) => [row.id, `${row.name} (${row.email})`]));
}
