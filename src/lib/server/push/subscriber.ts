import { and, eq } from "drizzle-orm";

import { parseRoles, type ShellName, shellOf } from "#lib/auth/index.ts";
import { asAdmitted } from "#lib/server/access/viewer.ts";
import { tenantOf } from "#lib/server/auth/index.ts";
import { startRun } from "#lib/server/auth/runs.ts";
import { db } from "#lib/server/db/index.ts";
import { member, type pushSubscription, user } from "#lib/server/db/schema.ts";

/**
 * Runs `work` as whoever turned on `subscription`, in its organization and the shell their roles
 * there make now, so it reads what they may read themselves, and no more. Undefined, without running
 * it, for someone who is no longer a member. Only for reading what to tell them: a change made in it
 * would be logged as theirs.
 */
export async function asSubscriber<T>(
	{
		organizationId,
		userId,
	}: Pick<typeof pushSubscription.$inferSelect, "organizationId" | "userId">,
	work: (shell: ShellName) => Promise<T>,
): Promise<T | undefined> {
	const [found] = await db
		.select({ user, role: member.role })
		.from(member)
		.innerJoin(user, eq(user.id, member.userId))
		.where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)));
	if (!found) return undefined;
	const roles = parseRoles(found.role);
	const tenant = await tenantOf(organizationId, { roles });
	if (!tenant) return undefined;
	const { name } = shellOf(roles);
	return await startRun({ user: found.user, tenant }, () => asAdmitted(name, () => work(name)));
}
