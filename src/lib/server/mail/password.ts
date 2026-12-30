import { brand } from "#lib/brand.ts";

import { escapeHtml } from "./html.ts";
import type { Mail } from "./send.ts";

/** The email with the link to choose a new password, in the language it was asked for in. */
export const passwordMail = ({
	to,
	name,
	url,
}: {
	to: string;
	name: string;
	url: string;
}): Mail => ({
	to,
	subject: m.auth_reset_mail_subject({ app: brand.name }),
	text: [m.auth_reset_mail_intro({ name }), "", url, "", m.auth_reset_mail_ignore()].join("\n"),
	html: [
		`<p>${escapeHtml(m.auth_reset_mail_intro({ name }))}</p>`,
		`<p><a href="${escapeHtml(url)}">${escapeHtml(m.auth_reset_choose())}</a></p>`,
		`<p>${escapeHtml(m.auth_reset_mail_ignore())}</p>`,
	].join("\n"),
});
