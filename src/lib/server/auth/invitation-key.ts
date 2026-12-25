import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The key in an invitation's link (`/invite/<key>`): the invitation's id, signed with the app's
 * secret. Whoever opens the link may create the invited address's account, so only its mail may
 * hold the key. The id alone opens nothing: the members page and the activity log can carry it.
 */
import { BETTER_AUTH_SECRET } from "$app/env/private";

const signature = (id: string) =>
	createHmac("sha256", BETTER_AUTH_SECRET).update(`invitation:${id}`).digest("base64url");

/** The key of invitation `id`, for the link in its mail and nowhere else. */
export const invitationKey = (id: string) => `${id}.${signature(id)}`;

/** The id of the invitation `key` opens, or `undefined` for a key the app didn't make. */
export function invitationIdOf(key: string) {
	const id = key.slice(0, Math.max(0, key.lastIndexOf(".")));
	const [given, wanted] = [Buffer.from(key), Buffer.from(invitationKey(id))];
	return given.byteLength === wanted.byteLength && timingSafeEqual(given, wanted) ? id : undefined;
}
