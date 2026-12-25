import { getRequestEvent } from "$app/server";
import { invalid, redirect } from "@sveltejs/kit";
import { isAPIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";

import { invitationState, isCustomerContact, parseRoles, shellOf } from "#lib/auth/index.ts";
import { recordActivityAfter } from "#lib/server/activity/index.ts";
import { auth, currentUser, invitationIdOf } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { invitation, member, organization, portalContact, user } from "#lib/server/db/schema.ts";
import { Refused } from "#lib/server/refused.ts";
import { forAnyone, forUsers } from "#lib/server/remote-functions.ts";

import { newPassword } from "../../new-password.ts";

/**
 * An invitation, looked up by the key in the emailed link (`invitationKey()`). Anyone with the link
 * may open it, so this is the one lookup that isn't scoped to a tenant: the signed key is the proof.
 */
async function findInvitation(key: string) {
	const id = invitationIdOf(key);
	if (!id) return;
	const [found] = await db
		.select({
			id: invitation.id,
			email: invitation.email,
			role: invitation.role,
			status: invitation.status,
			expiresAt: invitation.expiresAt,
			organizationId: invitation.organizationId,
			organization: organization.name,
			inviter: user.name,
		})
		.from(invitation)
		.innerJoin(organization, eq(invitation.organizationId, organization.id))
		.leftJoin(user, eq(invitation.inviterId, user.id))
		.where(eq(invitation.id, id));
	return found ? { ...found, state: invitationState(found) } : undefined;
}

/** What the invitation page shows: who is invited where, and whether it can still be accepted. */
export const getInvitation = forAnyone.query(v.string(), async (key) => {
	const found = await findInvitation(key);
	if (!found) return null;
	const { organization, inviter, state } = found;
	if (state !== "pending") return { organization, inviter, state } as const;

	const existing = await db.query.user.findFirst({
		columns: { id: true },
		where: eq(user.email, found.email),
	});
	return {
		organization,
		inviter,
		state,
		email: found.email,
		roles: parseRoles(found.role ?? "member"),
		expiresAt: found.expiresAt,
		/** Whether the invited email has an account already, to sign in with rather than create. */
		hasAccount: !!existing,
		signedInAs: getRequestEvent().locals.user?.email ?? null,
	};
});

/** The invitation, if it can still be accepted; otherwise the form says why not. */
async function pendingInvitation(key: string) {
	const found = await findInvitation(key);
	if (found?.state !== "pending") throw new Refused(m.auth_invite_no_longer());
	return found;
}

/**
 * Runs better-auth's accept-invitation as `user`, with `headers`' session, and logs it in the
 * invitation's organization (which isn't the user's current one yet). A customer contact's
 * invitation also links their account to the contact it was sent for (`portal_contact`), in the
 * invitation's organization by its id: the user isn't in it yet, so `inTenant()` can't scope it.
 * If the contact's gone (revoked meanwhile), the membership goes too, and the form says so.
 */
async function accept(
	found: { id: string; email: string; role: string | null; organizationId: string },
	user: { id: string; name: string },
	headers: Headers,
) {
	try {
		await auth.api.acceptInvitation({ body: { invitationId: found.id }, headers });
	} catch (e) {
		// better-auth's own messages are in English.
		if (isAPIError(e) && e.statusCode < 500)
			throw new Refused(e.message || m.auth_invite_accept_failed());
		throw e;
	}
	if (isCustomerContact(parseRoles(found.role ?? "member"))) {
		const linked = await db
			.update(portalContact)
			.set({ userId: user.id, invitationId: null })
			.where(
				and(
					eq(portalContact.organizationId, found.organizationId),
					eq(portalContact.invitationId, found.id),
				),
			)
			.returning({ id: portalContact.id });
		// The contact's access was revoked while they accepted: no membership without a contact,
		// which would be a customer's role with no customer to see.
		if (!linked.length) {
			await db
				.delete(member)
				.where(and(eq(member.organizationId, found.organizationId), eq(member.userId, user.id)));
			throw new Refused(m.auth_invite_no_longer());
		}
	}
	await recordActivityAfter(
		{ action: "accepted", subject: { type: "invitation", id: found.id, label: found.email } },
		{ organizationId: found.organizationId, user },
	);
}

/** Where someone who accepted `found` starts: their shell's home, by the role it invites with. */
const startPage = (found: { role: string | null }) =>
	shellOf(parseRoles(found.role ?? "member")).home;

/** Accepts the invitation as the signed-in user, who then works in its organization. */
export const acceptInvitation = forUsers.form(v.object({ key: v.string() }), async ({ key }) => {
	const signedIn = currentUser();
	const found = await pendingInvitation(key);
	if (found.email !== signedIn.email.toLowerCase()) {
		throw new Refused(m.auth_invite_wrong_email({ email: found.email, current: signedIn.email }));
	}
	// Also makes the invitation's organization the active one.
	await accept(found, signedIn, getRequestEvent().request.headers);
	redirect(303, startPage(found));
});

/**
 * Creates an account for exactly the invited email address (sign-up is otherwise disabled), signs
 * in with it and accepts the invitation. Opening the emailed link proves the address.
 */
export const createAccount = forAnyone.form(
	v.object({
		key: v.string(),
		name: v.pipe(v.string(), v.trim(), v.nonEmpty(m.auth_invite_name_required)),
		// The leading underscores keep the passwords out of the page after a failed submission.
		_password: newPassword(),
		_confirm: v.string(),
	}),
	async ({ key, name, _password, _confirm }, issue) => {
		if (_password !== _confirm) invalid(issue._confirm(m.auth_invite_passwords_differ()));
		const found = await pendingInvitation(key);
		const { email } = found;
		const existing = await db.query.user.findFirst({
			columns: { id: true },
			where: eq(user.email, email),
		});
		if (existing) throw new Refused(m.auth_invite_account_exists({ email }));

		const context = await auth.$context;
		const created = await context.internalAdapter.createUser(
			{ email, name, emailVerified: true },
			{ method: "email-password" },
		);
		await context.internalAdapter.linkAccount({
			userId: created.id,
			providerId: "credential",
			accountId: created.id,
			password: await context.password.hash(_password),
		});

		// Signs in (the cookie goes to the browser through the `sveltekitCookies` plugin), then accepts
		// with the new session.
		const { headers } = await auth.api.signInEmail({
			body: { email, password: _password },
			headers: getRequestEvent().request.headers,
			returnHeaders: true,
		});
		const cookie = headers
			.getSetCookie()
			.map((setCookie) => setCookie.split(";", 1)[0])
			.join("; ");
		await accept(found, created, new Headers({ cookie }));
		redirect(303, startPage(found));
	},
);

/** Signs out someone who opened an invitation for another address, so the right person can. */
export const signOutForInvitation = forAnyone.form(
	v.object({ key: v.string() }),
	async ({ key }) => {
		await auth.api.signOut({ headers: getRequestEvent().request.headers });
		redirect(303, `/invite/${encodeURIComponent(key)}`);
	},
);
