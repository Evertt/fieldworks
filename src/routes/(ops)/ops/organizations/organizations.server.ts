/** Adds an organization with its owner's invitation, and replaces that invitation. */
import { and, eq, isNull } from "drizzle-orm";

import { INVITATION_EXPIRES_IN } from "#lib/auth/index.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { accountLink, currentTenant, invitationKey } from "#lib/server/auth/index.ts";
import { asDeveloperIn } from "#lib/server/bug-reports/developers.ts";
import { db, type Transaction } from "#lib/server/db/index.ts";
import { invitation, member, organization } from "#lib/server/db/schema.ts";
import { invitationMail, sendMail } from "#lib/server/mail/index.ts";
import { Refused } from "#lib/server/refused.ts";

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

/** Mails the owner their invitation. The answer says whether it went out. */
export async function deliver(
	{ invited, subject, name, inviter }: Awaited<ReturnType<typeof invite>>,
	action: "sent" | "resent",
) {
	const { email: owner, organizationId } = invited;
	try {
		await sendMail(
			invitationMail({
				to: owner,
				organization: name,
				inviter,
				role: invited.role,
				url: accountLink(`/invite/${invitationKey(invited.id)}`).href,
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

/** A new organization, with an invitation for its owner. */
export const createOrganization = ({ name, owner }: { name: string; owner: string }) =>
	db.transaction(async (tx) => {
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

/** A new invitation for the owner of an organization nobody joined yet; the one they had ends. */
export const replaceInvitation = ({
	organizationId,
	owner,
	expires,
}: {
	organizationId: string;
	owner: string;
	expires: number;
}) =>
	asDeveloperIn(organizationId, () =>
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
