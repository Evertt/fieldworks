/** The organizations here, for who runs the installation: how each is doing, and adding one. */
import { and, count, eq, isNull, max } from "drizzle-orm";
import * as v from "valibot";

import { INVITATION_EXPIRES_IN } from "#lib/auth/index.ts";
import { email, hiddenInt, text, textMax } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { accountLink, currentTenant } from "#lib/server/auth/index.ts";
import { asDeveloperIn } from "#lib/server/bug-reports/developers.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import {
	invitation,
	member,
	order,
	organization,
	organizationModule,
} from "#lib/server/db/schema.ts";
import { nocase } from "#lib/server/lists/index.ts";
import { invitationMail, sendMail } from "#lib/server/mail/index.ts";
import { Refused } from "#lib/server/refused.ts";
import { forDevelopers } from "#lib/server/remote-functions.ts";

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

/** A short name for URLs made of `name`: lower-case letters, digits and dashes. */
const slugOf = (name: string) =>
	name
		.normalize("NFKD")
		.replace(/\p{Mark}/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "") || "organization";

/** The organization and its first invitation commit together. Only mail runs afterwards. */
async function invite(tx: Transaction, email: string, previousExpiry = 0) {
	const { organizationId, user, name } = currentTenant();
	const invited = {
		id: crypto.randomUUID(),
		organizationId,
		email,
		role: "owner",
		inviterId: user.id,
		expiresAt: new Date(Math.max(previousExpiry + 1, Date.now() + INVITATION_EXPIRES_IN * 1000)),
	};
	await tx.insert(invitation).values(invited);
	const subject = { type: "invitation" as const, id: invited.id, label: email };
	await recordActivity(tx, { action: "created", subject });
	return { invited, subject, name, inviter: user.name };
}

async function deliver(
	{ invited, subject, name, inviter }: Awaited<ReturnType<typeof invite>>,
	action: "sent" | "resent",
) {
	const { email: owner, organizationId } = invited;
	void getInstallation().refresh();
	try {
		await sendMail(
			invitationMail({
				to: owner,
				organization: name,
				inviter,
				role: invited.role,
				url: accountLink(`/invite/${invited.id}`).href,
				expiresAt: invited.expiresAt,
			}),
			{ requireTransport: true },
		);
	} catch {
		return { owner, sent: false };
	}
	await asDeveloperIn(organizationId, () =>
		db.transaction((tx) => recordActivity(tx, { action, subject })),
	);
	return { owner, sent: true };
}

export const addOrganization = forDevelopers.form(
	v.object({
		name: v.pipe(text(m.settings_organizations_name_required), textMax(100)),
		owner: email(m.auth_email_required),
	}),
	async ({ name, owner }) => {
		const result = await db.transaction(async (tx) => {
			// A double submit for an unclaimed organization should lead to resend.
			const [pending] = await tx
				.select({ id: organization.id })
				.from(organization)
				.innerJoin(invitation, eq(invitation.organizationId, organization.id))
				.leftJoin(member, eq(member.organizationId, organization.id))
				.where(
					and(
						isNull(member.id),
						eq(organization.name, name),
						eq(invitation.email, owner),
						eq(invitation.role, "owner"),
						eq(invitation.status, "pending"),
					),
				)
				.limit(1);
			if (pending) throw new Refused(m.settings_organizations_pending());
			const id = crypto.randomUUID();
			const slug = slugOf(name);
			const fields = { id, name, createdAt: new Date() };
			const [created] = await tx
				.insert(organization)
				.values({ ...fields, slug })
				.onConflictDoNothing({ target: organization.slug })
				.returning({ id: organization.id });
			if (!created) await tx.insert(organization).values({ ...fields, slug: slug + "-" + id });
			return asDeveloperIn(id, () => invite(tx, owner), tx);
		});
		return deliver(result, "sent");
	},
);

export const resendOwner = forDevelopers.form(
	v.object({
		organizationId: v.string(),
		owner: email(),
		expires: hiddenInt({ min: 1, max: 8640000000000000 }),
	}),
	async ({ organizationId, owner, expires }) => {
		const result = await asDeveloperIn(organizationId, () =>
			db.transaction(async (tx) => {
				const [claimed] = await tx
					.select({ id: member.id })
					.from(member)
					.where(eq(member.organizationId, organizationId))
					.limit(1);
				if (claimed) throw new Refused(m.settings_organizations_changed());
				const [previous] = await tx
					.update(invitation)
					.set({ status: "canceled" })
					.where(
						and(
							eq(invitation.organizationId, organizationId),
							eq(invitation.role, "owner"),
							eq(invitation.status, "pending"),
							eq(invitation.email, owner),
							eq(invitation.expiresAt, new Date(expires)),
						),
					)
					.returning({ id: invitation.id });
				if (!previous) throw new Refused(m.settings_organizations_changed());
				await recordActivity(tx, {
					action: "cancelled",
					subject: { type: "invitation", id: previous.id, label: owner },
				});
				return invite(tx, owner, expires);
			}),
		);
		return deliver(result, "resent");
	},
);
