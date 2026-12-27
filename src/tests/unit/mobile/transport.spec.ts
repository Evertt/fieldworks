import { afterEach, expect, test, vi } from "vite-plus/test";

import { ConnectionFailure } from "#lib/errors/classify.ts";

const { invoke, recallAnswer, serverUnreached, forgetAnswer } = vi.hoisted(() => ({
	invoke: vi.fn(),
	recallAnswer: vi.fn(),
	serverUnreached: vi.fn(),
	forgetAnswer: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/api/core", () => ({
	invoke,
	Channel: class {
		constructor(public send: (body: unknown) => void) {}
	},
}));
vi.mock("$app/navigation", () => ({ refreshAll: vi.fn() }));
vi.mock("../../../mobile/offline.ts", () => ({
	askedAt: () => 0,
	isUnreached: () => false,
	forgetOldAnswers: async () => {},
	backOnline: vi.fn(),
	showMissing: vi.fn(),
	recallAnswer,
	serverUnreached,
	forgetAnswer,
}));

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

const read = "/_app/remote/visit";
const write = "/_app/remote/add";
const change = { method: "POST", body: "change" };

async function phone() {
	vi.stubGlobal("window", { fetch });
	vi.stubGlobal("location", new URL("https://phone.test/"));
	vi.stubGlobal("addEventListener", vi.fn());
	const { connectBackend } = await import("../../../mobile/transport.ts");
	await connectBackend();
	return window.fetch;
}

test("a write is never served from a saved answer or sent as the connectivity check", async () => {
	const request = await phone();
	invoke.mockRejectedValue("unconnected: refused");
	recallAnswer.mockResolvedValue("old visit");
	expect(await (await request(read)).text()).toBe("old visit");
	await expect(request(write, change)).rejects.toMatchObject({ outcome: "unsent" });
	invoke.mockRejectedValue("unreached: timeout");
	await expect(request(write, change)).rejects.toMatchObject({ outcome: "unknown" });
	expect(recallAnswer).toHaveBeenCalledTimes(1);
	for (const [retry] of serverUnreached.mock.calls) {
		await expect(retry()).rejects.toBeInstanceOf(ConnectionFailure);
		expect(invoke).toHaveBeenLastCalledWith(
			"backend_fetch",
			expect.objectContaining({
				request: expect.objectContaining({ method: "GET", path: read, body: null }),
			}),
		);
	}
});

test("a broken response after the server received the change leaves its outcome unknown", async () => {
	const request = await phone();
	invoke.mockImplementationOnce((_, { onPart }) => {
		onPart.send({ error: "lost response" });
		return { status: 200, headers: [] };
	});
	await expect(request(write, change)).rejects.toMatchObject({ outcome: "unknown" });
	expect(recallAnswer).not.toHaveBeenCalled();
});

test("a refusal forgets the saved visit and is never replaced with its old contents", async () => {
	const request = await phone();
	recallAnswer.mockResolvedValue("old visit");
	invoke.mockImplementationOnce((_, { onPart }) => {
		onPart.send(null);
		return { status: 403, headers: [] };
	});
	expect((await request(read)).status).toBe(403);
	expect(recallAnswer).not.toHaveBeenCalled();
	expect(forgetAnswer).toHaveBeenCalledWith(read);
});
