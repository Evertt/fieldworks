import { expect, test, vi } from "vite-plus/test";
import { experimental_readRawConfig, type Unstable_RawConfig } from "wrangler";

import { readBrand } from "./brand.ts";
import { checkRelease, checkResources, workerConfig } from "./deploy-brand.ts";

const acme = readBrand(process.cwd(), "acme");
const base: Unstable_RawConfig = experimental_readRawConfig({ config: "wrangler.jsonc" }).rawConfig;

test("the brand gets its own Worker, database, buckets and domain", () => {
	const config = workerConfig(acme, base);
	const { env, ...production } = base;
	expect(env).toBeDefined();
	expect(config).toStrictEqual({
		...production,
		name: "acme",
		workers_dev: false,
		routes: [{ pattern: "service.acme.example", custom_domain: true }],
		vars: { ORIGIN: acme.server, MAIL_FROM: "Acme Service <noreply@acme.example>" },
		r2_buckets: [
			{ binding: "BUG_REPORTS", bucket_name: "acme-bug-reports" },
			{ binding: "PHOTOS", bucket_name: "acme-photos" },
		],
	});
	expect(JSON.stringify(config)).not.toMatch(/fieldworks/i);
});

test("workers.dev serves the Worker's own name without a custom domain", () => {
	const server = "https://acme.example.workers.dev";
	const config = workerConfig({ ...acme, server }, base);
	expect(config.workers_dev).toBe(true);
	expect(config).not.toHaveProperty("routes");
	expect(() =>
		workerConfig({ ...acme, server: "https://other.example.workers.dev" }, base),
	).toThrow(/Worker name/);
	expect(() => workerConfig({ ...acme, server: server + ":8443" }, base)).toThrow(/port/);
});

test("CI owns Fieldworks and every configured Worker and bucket is reserved", () => {
	expect(() => workerConfig({ ...acme, id: "fieldworks" }, base)).toThrow(/CI/);
	for (const collision of [
		{ name: "acme" },
		{ r2_buckets: [{ binding: "OTHER", bucket_name: "acme-photos" }] },
		{ r2_buckets: [{ binding: "OTHER", bucket_name: "acme-bug-reports" }] },
	]) {
		expect(() => workerConfig(acme, collision)).toThrow(/already uses/);
		expect(() => workerConfig(acme, { env: { another: collision } })).toThrow(/already uses/);
	}
});

test("a real deploy requires a clean main at the remote tip", () => {
	const git = (branch: string, status: string, head: string) => (command: string) =>
		({ branch, status, "rev-parse": head, "ls-remote": "abc\trefs/heads/main" })[command]!;
	expect(() => checkRelease(git("topic", "", "abc"))).toThrow(/clean/);
	expect(() => checkRelease(git("main", "?? new", "abc"))).toThrow(/clean/);
	expect(() => checkRelease(git("main", "", "def"))).toThrow(/origin\/main/);
	checkRelease(git("main", "", "abc"));
});

test("check the secrets and both buckets before building a release", () => {
	const buckets = ["acme-bug-reports", "acme-photos"];
	const secrets = ["BETTER_AUTH_SECRET", "OPS_TOKEN", "PUSH_KEYS", "SMTP_URL"].map((name) => ({
		name,
	}));
	const run = vi.fn(() => JSON.stringify(secrets));
	checkResources(buckets, run);
	expect(run.mock.calls).toEqual([
		["secret", "list", "--format", "json"],
		["r2", "bucket", "info", buckets[0]],
		["r2", "bucket", "info", buckets[1]],
	]);
	secrets.pop();
	expect(() => checkResources(buckets, run)).toThrow(/SMTP_URL/);
});
