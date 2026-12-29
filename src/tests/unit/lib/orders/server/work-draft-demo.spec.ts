import { afterEach, expect, test, vi } from "vite-plus/test";

import { demoWorkDraft } from "#lib/orders/server/work-draft-demo.ts";

const { env, generate, register } = vi.hoisted(() => {
	const generate = vi.fn(async () => "synthetic");
	return {
		env: {
			WORK_DRAFT_HAIKU_DEMO: true,
			DEMO_SIGN_IN: true,
			ORIGIN: "http://localhost:4327",
			DATABASE_URL: "file:fictional.db",
			ANTHROPIC_API_KEY: "synthetic",
		},
		generate,
		register: vi.fn(() => generate),
	};
});
vi.mock("$app/env/private", () => env);
vi.mock("#lib/orders/server/work-draft-anthropic.ts", () => ({ anthropicWorkDraft: register }));

const settings = { ...env };
afterEach(() => {
	Object.assign(env, settings);
	vi.clearAllMocks();
});

test.each([
	{ WORK_DRAFT_HAIKU_DEMO: false },
	{ DEMO_SIGN_IN: false },
	{ ANTHROPIC_API_KEY: "" },
	{ DATABASE_URL: "libsql://remote.example" },
	{ ORIGIN: "http://localhost.example.com" },
	{ ORIGIN: "https://example.test" },
])("the paid demo is unavailable with %j", (override) => {
	Object.assign(env, override);
	expect(demoWorkDraft("org-shltr")).toBeUndefined();
	expect(register).not.toHaveBeenCalled();
});

test("only SHLTR demo calls are allowed, and a timed out attempt counts towards the cap", async () => {
	expect(demoWorkDraft("org-north")).toBeUndefined();
	const provider = demoWorkDraft("org-shltr")!;
	expect(demoWorkDraft("org-shltr")).toBe(provider);
	const input = { language: "nl" as const, text: "Test", parts: [], units: [] };
	const signal = new AbortController().signal;
	generate.mockRejectedValueOnce(new Error("timeout"));
	await expect(provider(input, signal)).rejects.toThrow("timeout");
	for (let i = 1; i < 60; i++) await provider(input, signal);
	expect(await provider(input, signal)).toBe("");
	expect(generate).toHaveBeenCalledTimes(60);
	env.WORK_DRAFT_HAIKU_DEMO = false;
	expect(demoWorkDraft("org-shltr")).toBeUndefined();
});
