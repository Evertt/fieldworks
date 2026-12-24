/** The organizations here, for who runs the installation: how each is doing, and adding one. */
import { ORIGIN } from "$app/env/private";
import { getRequestEvent } from "$app/server";
import { count, eq, max } from "drizzle-orm";
import * as v from "valibot";

import { INVITATION_EXPIRES_IN } from "#lib/auth/index.ts";
import { email, text, textMax } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { currentTenant } from "#lib/server/auth/index.ts";
import { asDeveloperIn } from "#lib/server/bug-reports/developers.ts";
import { db } from "#lib/server/db/index.ts";
import {
	invitation,
	member,
	order,
	organization,
	organizationModule,
} from "#lib/server/db/schema.ts";
import { nocase } from "#lib/server/lists/index.ts";
import { invitationMail, sendMail } from "#lib/server/mail/index.ts";
import { forDevelopers } from "#lib/server/remote-functions.ts";

/** Every organization, by name, with how much it's used. */
export const getInstallation = forDevelopers.query(async () => {
	const [organizations, members, orders, modules] = await Promise.all([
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
			.select({ id: organizationModule.organizationId, count: count() })
			.from(organizationModule)
			.groupBy(organizationModule.organizationId),
	]);
	const of = (rows: { id: string; count: number }[], id: string) =>
		rows.find((row) => row.id === id)?.count ?? 0;
	return organizations.map((each) => ({
		...each,
		members: of(members, each.id),
		orders: of(orders, each.id),
		modules: of(modules, each.id),
		latestOrder: orders.find((row) => row.id === each.id)?.latest ?? null,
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

/**
 * Adds an organization and mails its owner an invitation, who sets it up from there: the modules,
 * the company's details, the team.
 */
export const addOrganization = forDevelopers.form(
	v.object({
		name: v.pipe(text(m.settings_organizations_name_required), textMax(100)),
		owner: email(m.auth_email_required),
	}),
	async ({ name, owner }) => {
		const id = crypto.randomUUID();
		const wanted = slugOf(name);
		const [taken] = await db
			.select({ id: organization.id })
			.from(organization)
			.where(eq(organization.slug, wanted));
		const now = new Date();
		await db.insert(organization).values({
			id,
			name,
			slug: taken ? `${wanted}-${id.slice(0, 4)}` : wanted,
			createdAt: now,
		});
		await asDeveloperIn(id, async () => {
			const { user } = currentTenant();
			const invited = {
				id: crypto.randomUUID(),
				organizationId: id,
				email: owner,
				role: "owner",
				inviterId: user.id,
				expiresAt: new Date(now.getTime() + INVITATION_EXPIRES_IN * 1000),
			};
			await db.transaction(async (tx) => {
				await tx.insert(invitation).values(invited);
				await recordActivity(tx, {
					action: "sent",
					subject: { type: "invitation", id: invited.id, label: owner },
				});
			});
			await sendMail(
				invitationMail({
					to: owner,
					organization: name,
					inviter: user.name,
					role: invited.role,
					url: new URL(`/invite/${invited.id}`, ORIGIN || getRequestEvent().url.origin).href,
					expiresAt: invited.expiresAt,
				}),
			);
		});
		void getInstallation().refresh();
		return { owner };
	},
);
