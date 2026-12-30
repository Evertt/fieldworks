import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { experimental_readRawConfig, type Unstable_RawConfig } from "wrangler";

import { type BrandDefinition, readBrand } from "./brand.ts";

export function workerConfig(brand: BrandDefinition, base: Unstable_RawConfig) {
	const { id, server, name, mailFrom } = brand;
	if (id === "fieldworks") throw new Error("CI deploys Fieldworks.");

	const buckets = [
		{ binding: "BUG_REPORTS", bucket_name: `${id}-bug-reports` },
		{ binding: "PHOTOS", bucket_name: `${id}-photos` },
	];
	for (const worker of [base, ...Object.values(base.env ?? {})]) {
		if (worker.name === id) throw new Error(`wrangler.jsonc already uses Worker ${id}.`);
		for (const { bucket_name } of buckets) {
			if (worker.r2_buckets?.some((bucket) => bucket.bucket_name === bucket_name)) {
				throw new Error(`wrangler.jsonc already uses bucket ${bucket_name}.`);
			}
		}
	}

	const { hostname, port } = new URL(server);
	if (port) throw new Error(`Remove the port from the brand's server ${server}.`);
	const workersDev = hostname.endsWith(".workers.dev");
	if (workersDev && hostname.split(".")[0] !== id) {
		throw new Error(`The workers.dev address must start with "${id}." to match the Worker name.`);
	}

	// Copy only what every Worker shares. AppDatabase belongs to this Worker.
	return {
		name: id,
		main: base.main,
		compatibility_date: base.compatibility_date,
		compatibility_flags: base.compatibility_flags,
		assets: base.assets,
		rules: base.rules,
		durable_objects: base.durable_objects,
		migrations: base.migrations,
		triggers: base.triggers,
		observability: base.observability,
		r2_buckets: buckets,
		vars: { ORIGIN: server, MAIL_FROM: `${name} <${mailFrom}>` },
		workers_dev: workersDev,
		...(!workersDev && { routes: [{ pattern: hostname, custom_domain: true }] }),
	} satisfies Unstable_RawConfig;
}

export function checkRelease(git: (...args: string[]) => string) {
	if (git("branch", "--show-current") !== "main" || git("status", "--porcelain")) {
		throw new Error("Deploy from a clean checkout of main, or use --dry-run.");
	}
	const [main] = git("ls-remote", "--exit-code", "origin", "refs/heads/main").split(/\s/);
	if (git("rev-parse", "HEAD") !== main) throw new Error("Update main to match origin/main first.");
}

export function checkResources(buckets: string[], wrangler: (...args: string[]) => string) {
	const secrets: { name: string }[] = JSON.parse(wrangler("secret", "list", "--format", "json"));
	const missing = ["BETTER_AUTH_SECRET", "OPS_TOKEN", "PUSH_KEYS", "SMTP_URL"].filter(
		(key) => !secrets.some((secret) => secret.name === key),
	);
	if (missing.length) {
		throw new Error(`Set the missing Worker secrets first: ${missing.join(", ")}.`);
	}
	for (const bucket of buckets) wrangler("r2", "bucket", "info", bucket);
}

if (import.meta.main) {
	const { positionals, values } = parseArgs({
		allowPositionals: true,
		options: { "dry-run": { type: "boolean" } },
	});
	if (positionals.length !== 1) throw new Error("Usage: pnpm deploy:brand <id> [--dry-run]");
	const dry = values["dry-run"];
	const brand = readBrand(process.cwd(), positionals[0]);
	const config = workerConfig(
		brand,
		experimental_readRawConfig({ config: "wrangler.jsonc" }).rawConfig,
	);
	const buckets = config.r2_buckets.map((bucket) => bucket.bucket_name);
	if (!dry) checkRelease((...args) => execFileSync("git", args, { encoding: "utf8" }).trim());

	// Beside wrangler.jsonc so main and assets stay relative to the repository root.
	const file = `.wrangler-brand-${brand.id}.json`;
	writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
	console.log(`${dry ? "Dry run for" : "Deploying"} ${brand.name} at ${brand.server}`);
	console.log(
		`Worker ${brand.id} with its own AppDatabase and buckets ${buckets.join(", ")} (${file})`,
	);
	const args = ["--config", file];
	if (!dry) {
		checkResources(buckets, (...command) =>
			execFileSync("wrangler", [...command, ...args], {
				encoding: "utf8",
				stdio: ["inherit", "pipe", "inherit"],
			}),
		);
	}

	// The adapter config only sets the output paths. Vite reads BRAND at build time.
	execFileSync("pnpm", ["build:cloudflare"], {
		env: {
			...process.env,
			BRAND: brand.id,
			...config.vars,
			// Only for route analysis. The Worker reads its own secret at runtime.
			BETTER_AUTH_SECRET: crypto.randomUUID(),
		},
		stdio: "inherit",
	});
	execFileSync("wrangler", ["deploy", ...args, ...(dry ? ["--dry-run"] : [])], {
		stdio: "inherit",
	});
}
