import { ORIGIN, BETTER_AUTH_SECRET, REFUSE_DEMO_PASSWORD } from "$app/env/private";
import { getRequestEvent } from "$app/server";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import { organization } from "better-auth/plugins/organization";
import { adminAc, memberAc, ownerAc } from "better-auth/plugins/organization/access";
import { sveltekitCookies } from "better-auth/svelte-kit";
import { and, eq, like, sql } from "drizzle-orm";

import { INVITATION_EXPIRES_IN } from "#lib/auth/index.ts";
import type { MemberRole } from "#lib/auth/index.ts";
import * as authSchema from "#lib/server/db/auth.schema.ts";
import { DEMO_PASSWORD } from "#lib/server/db/demo.ts";
import { db } from "#lib/server/db/index.ts";
import { invitationMail, passwordMail, sendMail } from "#lib/server/mail/index.ts";
import { endStreams } from "#lib/server/streams.ts";

import { invitationKey } from "./invitation-key.ts";

/**
 * The organization a user works in when they sign in: the first one they joined, or none yet (e.g.
 * while accepting their invitation).
 */
async function initialOrganizationId(userId: string) {
	// `all`, not `get`: drizzle's `get` fails on a raw query without rows.
	const [row] = await db.all<{ id: string }>(
		sql`select organization_id as id from member where user_id = ${userId} order by created_at limit 1`,
	);
	return row?.id ?? null;
}

/** Never let a request choose the destination of a production account link. */
export function accountLink(path: string) {
	const origin =
		ORIGIN || (import.meta.env.DEV ? new URL(getRequestEvent().request.url).origin : undefined);
	if (!origin) throw new Error("Missing public origin");
	return new URL(path, origin);
}

/** Invalidate all outstanding reset links when either password flow succeeds. */
export async function forgetResetLinks(userId: string) {
	const { verification } = authSchema;
	await db
		.delete(verification)
		.where(and(eq(verification.value, userId), like(verification.identifier, "reset-password:%")));
}

export const auth = betterAuth({
	baseURL: ORIGIN,
	// Only the app's gated forms initiate these operations.
	disabledPaths: ["/request-password-reset", "/reset-password", "/change-password"],
	secret: BETTER_AUTH_SECRET,
	// The schema given, so the adapter doesn't ask `db` for it while the module loads: on Cloudflare
	// the database is reached only inside a request (`#lib/server/db/durable.ts`).
	database: drizzleAdapter(db, { provider: "sqlite", schema: authSchema }),
	// Not at start-up, outside any request, for the same reason; the migrations' spec
	// (`migrations.spec.ts`) checks the tables against the schema instead.
	advanced: { database: { validateSchema: false } },
	// Accounts are created by the seed, `pnpm run org:create` and accepting an invitation
	// (`/invite/[key]`), not by sign-up.
	emailAndPassword: {
		enabled: true,
		disableSignUp: true,
		// "Forgot your password" (`/password`).
		sendResetPassword: async ({ user, token }) => {
			try {
				const url = accountLink("/password");
				url.hash = new URLSearchParams({ token }).toString();
				await sendMail(passwordMail({ to: user.email, name: user.name, url: url.href }), {
					requireTransport: true,
				});
			} catch (error) {
				// The library logs rejected callbacks verbatim. Keep transport details private, but for the
				// kind of failure.
				const { code, responseCode } = error as { code?: string; responseCode?: number };
				console.error(
					["Password reset delivery failed", code, responseCode].filter(Boolean).join(" "),
				);
			}
		},
		revokeSessionsOnPasswordReset: true,
		onPasswordReset: ({ user }) => forgetResetLinks(user.id),
	},
	hooks: {
		// The demo users' password is in the README. Where real data is next to the demo's, it signs in
		// nobody but through the demo buttons, whose accounts are fixed (`demo.remote.ts`).
		before: createAuthMiddleware(async ({ path, body }) => {
			if (!REFUSE_DEMO_PASSWORD || path !== "/sign-in/email") return;
			if (body?.password !== DEMO_PASSWORD || getRequestEvent().locals.demoSignIn) return;
			throw new APIError("UNAUTHORIZED", { message: "Invalid email or password" });
		}),
	},
	databaseHooks: {
		session: {
			create: {
				before: async (session, ctx) => ({
					data: {
						...session,
						activeOrganizationId:
							(ctx?.path === "/change-password" && ctx.context.session?.user.id === session.userId
								? getRequestEvent().locals.tenant?.organizationId
								: undefined) ?? (await initialOrganizationId(session.userId)),
					},
				}),
			},
			// Switched to another organization, maybe in another tab: the open ones follow. (Also when
			// a session is prolonged, once a day: they only ask again.)
			update: { after: async ({ userId }) => endStreams({ userId }) },
			// Signed out, or signed out elsewhere by a new password: the open tabs hear nothing more.
			delete: { after: async ({ userId }) => endStreams({ userId }) },
		},
	},
	plugins: [
		// Tenants. Organizations are created by the seed and `pnpm run org:create`, not by users.
		// Owners and admins invite people by email; see `settings/members` and `/invite/[key]`.
		organization({
			allowUserToCreateOrganization: false,
			disableOrganizationDeletion: true,
			// better-auth's roles plus field engineers and customer contacts, who may manage nothing
			// (see `#lib/auth/roles.ts`).
			roles: {
				owner: ownerAc,
				admin: adminAc,
				member: memberAc,
				engineer: memberAc,
				customer: memberAc,
			} satisfies Record<MemberRole, unknown>,
			invitationExpiresIn: INVITATION_EXPIRES_IN,
			organizationHooks: {
				afterRemoveMember: async ({ member }) => endStreams(member),
				afterUpdateMemberRole: async ({ member }) => endStreams(member),
			},
			sendInvitationEmail: async ({ id, email, role, organization, inviter, invitation }) => {
				await sendMail(
					invitationMail({
						to: email,
						organization: organization.name,
						inviter: inviter.user.name,
						role,
						url: accountLink(`/invite/${invitationKey(id)}`).href,
						expiresAt: invitation.expiresAt,
					}),
				);
			},
		}),
		sveltekitCookies(getRequestEvent), // make sure this is the last plugin in the array
	],
});
