/** The organizations here, for who runs the installation: how each is doing, and adding one. */
import { and, count, eq, max } from "drizzle-orm";
import * as v from "valibot";

import { email, hiddenInt, text, textMax } from "#lib/schema.ts";
import { db } from "#lib/server/db/index.ts";
import {
	invitation,
	member,
	order,
	organization,
	organizationModule,
} from "#lib/server/db/schema.ts";
import { nocase } from "#lib/server/lists/index.ts";
import { forDevelopers } from "#lib/server/remote-functions.ts";

import { createOrganization, deliver, replaceInvitation } from "./organizations.server.ts";

/** Every organization, by name, with how much it's used. */
export const getInstallation = forDevelopers.query(async () => {
	const [organizations, members, orders, pending, modules] = await Promise.all([
		db
			.select({
				id: organization.id,
				name: organization.name,
				slug: organization.slug,
				createdAt: organization.createdAt,
			})
			.from(organization)
			.orderBy(nocase(organization.name)),
		db
			.select({ id: member.organizationId, count: count() })
			.from(member)
			.groupBy(member.organizationId),
		db
			.select({ id: order.organizationId, count: count(), latest: max(order.createdAt) })
			.from(order)
			.groupBy(order.organizationId),
		db
			.select({
				organizationId: invitation.organizationId,
				email: invitation.email,
				expires: invitation.expiresAt,
			})
			.from(invitation)
			.where(and(eq(invitation.role, "owner"), eq(invitation.status, "pending"))),
		db
			.select({ id: organizationModule.organizationId, count: count() })
			.from(organizationModule)
			.groupBy(organizationModule.organizationId),
	]);
	const memberCounts = new Map(members.map((r) => [r.id, r.count]));
	const work = new Map(orders.map((r) => [r.id, r]));
	const enabled = new Map(modules.map((r) => [r.id, r.count]));
	// No invitation id in the overview. It is also the secret for accepting it.
	const invitations = new Map(
		pending.map((r) => [r.organizationId, { email: r.email, expires: r.expires.getTime() }]),
	);
	return organizations.map((each) => ({
		...each,
		members: memberCounts.get(each.id) ?? 0,
		orders: work.get(each.id)?.count ?? 0,
		modules: enabled.get(each.id) ?? 0,
		latestOrder: work.get(each.id)?.latest ?? null,
		pending: memberCounts.has(each.id) ? null : (invitations.get(each.id) ?? null),
	}));
});

export const addOrganization = forDevelopers.form(
	v.object({
		name: v.pipe(text(m.settings_organizations_name_required), textMax(100)),
		owner: email(m.auth_email_required),
	}),
	async (input) => {
		const created = await createOrganization(input);
		void getInstallation().refresh();
		return deliver(created, "sent");
	},
);

export const resendOwner = forDevelopers.form(
	v.object({
		organizationId: v.string(),
		owner: email(),
		expires: hiddenInt({ min: 1, max: 8640000000000000 }),
	}),
	async (input) => {
		const replaced = await replaceInvitation(input);
		void getInstallation().refresh();
		return deliver(replaced, "resent");
	},
);
