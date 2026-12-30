import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { sendMail } from "#lib/server/mail/send.ts";

const env = vi.hoisted(() => ({
	MAIL_FROM: undefined as string | undefined,
	MAIL_OUTBOX: undefined as string | undefined,
	MAIL_REDIRECT_TO: undefined as string | undefined,
	SMTP_URL: undefined as string | undefined,
}));
vi.mock("$app/env/private", () => ({
	get MAIL_FROM() {
		return env.MAIL_FROM;
	},
	get MAIL_OUTBOX() {
		return env.MAIL_OUTBOX;
	},
	get MAIL_REDIRECT_TO() {
		return env.MAIL_REDIRECT_TO;
	},
	get SMTP_URL() {
		return env.SMTP_URL;
	},
}));

const smtp = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn() }));
vi.mock("nodemailer", () => ({
	createTransport: smtp.createTransport.mockImplementation(() => ({ sendMail: smtp.sendMail })),
}));

const mail = { to: "new@example.com", subject: "Hello", text: "Open https://example.com/x" };
let folder: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "mail-spec-"));
	env.MAIL_FROM = "Test <sender@example.com>";
	env.MAIL_OUTBOX = undefined;
	env.MAIL_REDIRECT_TO = undefined;
	env.SMTP_URL = undefined;
	smtp.sendMail.mockClear();
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

test("without SMTP_URL or MAIL_FROM, mail is logged with the brand's sender", async () => {
	env.MAIL_FROM = undefined;
	const log = vi.spyOn(console, "info").mockImplementation(() => {});
	expect(await sendMail(mail)).toBe(false);
	expect(log).toHaveBeenCalledOnce();
	expect(log.mock.calls[0][0]).toContain("From: Fieldworks <noreply@devign.nl>");
	expect(log.mock.calls[0][0]).toContain("To: new@example.com");
	expect(log.mock.calls[0][0]).toContain("https://example.com/x");
	expect(smtp.sendMail).not.toHaveBeenCalled();
	log.mockRestore();
});

test("MAIL_FROM overrides the brand's sender", async () => {
	env.SMTP_URL = "smtp://localhost:2525";
	expect(await sendMail(mail)).toBe(true);
	expect(smtp.createTransport).toHaveBeenCalledWith({ url: "smtp://localhost:2525" });
	expect(smtp.sendMail).toHaveBeenCalledWith({ from: env.MAIL_FROM, ...mail });
});

test("a file goes along through SMTP, and only by its name to the outbox and the log", async () => {
	const content = new TextEncoder().encode("%PDF-");
	const attachments = [{ filename: "ORD-1.pdf", contentType: "application/pdf", content }];
	env.SMTP_URL = "smtp://localhost:2525";
	await sendMail({ ...mail, attachments });
	expect(smtp.sendMail).toHaveBeenLastCalledWith(
		expect.objectContaining({
			attachments: [{ ...attachments[0], content: Buffer.from("%PDF-") }],
		}),
	);
	env.MAIL_OUTBOX = join(folder, "outbox.jsonl");
	await sendMail({ ...mail, attachments });
	expect(JSON.parse(readFileSync(env.MAIL_OUTBOX, "utf8")).attachments).toEqual([
		{ filename: "ORD-1.pdf", contentType: "application/pdf" },
	]);
});

test("with MAIL_REDIRECT_TO, mail goes there only, and says who it was for", async () => {
	env.SMTP_URL = "smtp://localhost:2525";
	env.MAIL_REDIRECT_TO = "tester@example.com";
	await sendMail(mail);
	const [sent] = smtp.sendMail.mock.calls[0];
	expect(sent).toEqual({
		...mail,
		from: env.MAIL_FROM,
		to: "tester@example.com",
		subject: "[new@example.com] Hello",
	});
});

test("on Cloudflare it connects to the server by its name", async () => {
	vi.resetModules();
	const { sendMail: send } = await import("#lib/server/mail/send.ts");
	const { createServer } = await import("node:net");
	const server = createServer((socket) => void socket.end()).listen(0);
	await new Promise((resolve) => server.once("listening", resolve));
	vi.stubGlobal("durableRequests", {});
	try {
		env.SMTP_URL = "smtp://localhost:2525";
		await send(mail);
		const { getSocket } = smtp.createTransport.mock.lastCall![0];
		const { port } = server.address() as { port: number };
		const connection = await new Promise((resolve, reject) =>
			getSocket(
				{ host: "localhost", port },
				(error: Error | null, socket?: { connection: unknown }) =>
					error ? reject(error) : resolve(socket!.connection),
			),
		);
		expect(connection).toMatchObject({ remotePort: port });
		(connection as { destroy(): void }).destroy();
	} finally {
		vi.unstubAllGlobals();
		server.close();
	}
});

test("a message SMTP refuses fails the call, for the caller to handle", async () => {
	env.SMTP_URL = "smtp://localhost:2525";
	smtp.sendMail.mockRejectedValueOnce(new Error("535 Authentication failed"));
	await expect(sendMail(mail)).rejects.toThrow("535 Authentication failed");
});

test("with MAIL_OUTBOX, mail is appended to that file, even if SMTP_URL is set", async () => {
	env.MAIL_OUTBOX = join(folder, "outbox.jsonl");
	env.SMTP_URL = "smtp://localhost:2525";
	expect(await sendMail(mail)).toBe(true);
	await sendMail({ ...mail, subject: "Again" });
	const lines = readFileSync(env.MAIL_OUTBOX, "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
	expect(lines).toMatchObject([
		{ ...mail, from: env.MAIL_FROM },
		{ ...mail, subject: "Again" },
	]);
	expect(smtp.sendMail).not.toHaveBeenCalled();
});

test("a required transport refuses console delivery", async () => {
	await expect(sendMail(mail, { requireTransport: true })).rejects.toThrow(
		"Mail transport unavailable",
	);
});
