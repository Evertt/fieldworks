/**
 * The ways to send a mail about a change (`docs/agents/kit.md`, "Mail"). Neither throws: a mail that
 * failed is logged, and the caller hears whether it went out, so whoever pressed Send can be told.
 */
import { afterCommit } from "#lib/server/db/serialize.ts";

import { type Mail, sendMail } from "./send.ts";

/**
 * Sends `mail` now, outside any transaction: on Cloudflare one holds every other request. Answers
 * whether it went out: not if the server refused it, nor if there is no server to send it with.
 */
export async function deliverMail(mail: Mail): Promise<boolean> {
	try {
		return await sendMail(mail);
	} catch (error) {
		console.error(`The mail "${mail.subject}" wasn't sent:`, error);
		return false;
	}
}

/**
 * Sends `mails`, or what the function given makes of the saved change, once the running transaction
 * (the outermost one) has committed; none if it rolls back. Answers a function that says whether all
 * of them went out. Hand it out of the transaction, and ask it there:
 *
 * ```ts
 * const delivered = await db.transaction(async (tx) => {
 *   …
 *   return mailAfterCommit([mail]);
 * });
 * return delivered();
 * ```
 *
 * Only the outermost transaction's rollback holds the mail back (`afterCommit()`): one registered in a
 * nested `tx.transaction()` that fails still goes out if the outer one catches that and commits. So
 * where a nested one may fail, register the mail after it succeeded, in the outer transaction.
 */
export function mailAfterCommit(
	mails: readonly Mail[] | (() => Promise<readonly Mail[]>),
): () => boolean {
	let delivered: boolean | undefined;
	afterCommit(async () => {
		// Until all went out, also if `mails` throws.
		delivered = false;
		let all = true;
		for (const mail of typeof mails === "function" ? await mails() : mails) {
			all = (await deliverMail(mail)) && all;
		}
		delivered = all;
	});
	return () => {
		if (delivered === undefined) throw new Error("Asked for the mail before the commit");
		return delivered;
	};
}
