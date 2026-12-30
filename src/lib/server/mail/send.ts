import { appendFile } from "node:fs/promises";
import type { Socket } from "node:net";

import { MAIL_FROM, MAIL_OUTBOX, MAIL_REDIRECT_TO, SMTP_URL } from "$app/env/private";
import type { Transporter } from "nodemailer";

import { brand } from "#lib/brand.ts";

export interface Mail {
	to: string;
	subject: string;
	text: string;
	html?: string;
	attachments?: { filename: string; contentType: string; content: Uint8Array }[];
}

let transport: Transporter | undefined;

/**
 * Connects to the SMTP server by its name. On its own nodemailer looks the name up and connects to the
 * address, and Cloudflare checks the certificate against what was connected to: STARTTLS then closes
 * the connection ("Connection closed unexpectedly"), whichever the server.
 */
async function socketByName(
	{ host, port }: { host?: string; port?: number | string },
	done: (error: Error | null, socket?: { connection: Socket }) => void,
) {
	const { connect } = await import("node:net");
	const socket = connect({ host: host!, port: Number(port ?? 587) });
	socket.once("error", done);
	socket.once("connect", () => {
		socket.off("error", done);
		done(null, { connection: socket });
	});
}

/**
 * Sends a message, depending on the environment (see "Deploying" in README.md):
 * - `MAIL_OUTBOX` set: appends it to that file as a line of JSON, for the end-to-end tests to read.
 *   It wins over `SMTP_URL`, so tests never send real mail.
 * - `SMTP_URL` set: sends it through that SMTP server. On Cloudflare too (`nodejs_compat`'s sockets),
 *   but there only with STARTTLS (`smtp://…:587`): an `smtps://` URL (port 465) can't connect.
 * - neither: logs it to the server console, e.g. for local development, or with `requireTransport`
 *   throws (a mail whose link gives access, which a server's log mustn't hold).
 *
 * With `MAIL_REDIRECT_TO` set, whichever it is goes to that address, and the subject says who it was
 * for: staging holds real customers' data, and must not mail them.
 *
 * Answers whether it went out: `false` if it was only logged. A mail about a change goes through
 * `deliverMail()` or `mailAfterCommit()` (`./deliver.ts`), which log a failure instead of throwing.
 */
export async function sendMail(mail: Mail, { requireTransport = false } = {}): Promise<boolean> {
	const { attachments = [], ...content } = mail;
	const message = { from: MAIL_FROM ?? `${brand.name} <${brand.mailFrom}>`, ...content };
	if (MAIL_REDIRECT_TO) {
		message.to = MAIL_REDIRECT_TO;
		message.subject = `[${mail.to}] ${mail.subject}`;
	}
	if (MAIL_OUTBOX) {
		// Of an attachment only what it is: a test reads its mail, not a file's bytes.
		const attached = attachments.map(({ filename, contentType }) => ({ filename, contentType }));
		await appendFile(
			MAIL_OUTBOX,
			`${JSON.stringify({ ...message, ...(attached.length && { attachments: attached }), sentAt: new Date().toISOString() })}\n`,
		);
	} else if (SMTP_URL) {
		if (!transport) {
			// Only loaded when it's used.
			const { createTransport } = await import("nodemailer");
			transport = createTransport({
				url: SMTP_URL,
				// Only there, where a TLS connection from the start (`smtps://`) can't be made anyway.
				...(globalThis.durableRequests && { getSocket: socketByName }),
			});
		}
		await transport.sendMail({
			...message,
			...(attachments.length && {
				attachments: attachments.map((each) => ({ ...each, content: Buffer.from(each.content) })),
			}),
		});
	} else if (requireTransport) {
		throw new Error("Mail transport unavailable");
	} else {
		console.info(
			`[mail] SMTP_URL isn't set, so this wasn't sent:\nFrom: ${message.from}\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n${attachments.map(({ filename }) => `[attached: ${filename}]\n`).join("")}`,
		);
		return false;
	}
	return true;
}
