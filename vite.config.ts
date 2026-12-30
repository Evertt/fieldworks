import { execSync } from "node:child_process";
import { globSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { paraglideVitePlugin } from "@inlang/paraglide-js";
import autoAdapter from "@sveltejs/adapter-auto";
import cloudflareAdapter from "@sveltejs/adapter-cloudflare";
import staticAdapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { mdsvex } from "mdsvex";
import type { ImportsMap } from "unplugin-auto-import/types";
import AutoImport from "unplugin-auto-import/vite";
import { defineConfig, lazyPlugins } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

import { brandAssets } from "./scripts/brand-icons.ts";
import { chosenBrand, publicBrand } from "./scripts/brand.ts";
import { linkMobileRoutes, mobileBackend, mobileBackendPlugin } from "./scripts/mobile-routes.ts";
import { generateModules, modulesPlugin } from "./scripts/modules.ts";
import {
	paraglideOptions,
	paraglideOutdirs,
	paraglideOutput,
	paraglideOutputStructure,
} from "./scripts/paraglide.ts";
import { wikiAppPlugin } from "./scripts/wiki-app.ts";
import { wikiMdsvex, wikiPagesPlugin } from "./scripts/wiki-pages.ts";

// Links the modules in `src/modules` into the app before anything reads `src/routes` or the
// registries (SvelteKit's sync, Vitest, the editor), see scripts/modules.ts.
generateModules(import.meta.dirname);

/**
 * Auto-import every shadcn-svelte component the way its docs import it:
 * - multi-part components as a namespace: `import * as Card from '#ui/card'` → `<Card.Root>`,
 *   `<Card.Header>`, …
 * - single-part components by their exported name: `import { Button } from '#ui/button'` →
 *   `<Button>`, `import { Toaster } from '#ui/sonner'` → `<Toaster>`
 */
function shadcnImports(): ImportsMap {
	const uiDir = "./src/lib/components/ui";
	const isPascalCase = (name: string) => /^[A-Z]\w*$/.test(name);
	const entries = readdirSync(uiDir).flatMap((name): [string, ImportsMap[string]][] => {
		const namespace = name.replace(/(?:^|-)(\w)/g, (_, c: string) => c.toUpperCase());
		const source = readFileSync(`${uiDir}/${name}/index.ts`, "utf8").replace(
			/\/\/.*|\/\*[\s\S]*?\*\//g,
			"",
		);
		// `Root`, `Root as Button`, `default as Toaster`, … (type exports excluded)
		const specifiers = [...source.matchAll(/export\s*\{([^}]*)\}/g)]
			.flatMap(([, list]) => list.split(","))
			.map((specifier) => specifier.trim())
			.filter((specifier) => specifier && !specifier.startsWith("type "))
			.map((specifier) => specifier.split(/\s+as\s+/));
		// Component parts are the un-aliased PascalCase exports (`Root`, `Header`, …).
		const parts = specifiers.filter((s) => s.length === 1 && isPascalCase(s[0]));
		// Name namespaces like shadcn does (`Root as InputOTP` → `InputOTP`, not `InputOtp`).
		const rootAlias = specifiers.find(([local, alias]) => local === "Root" && alias)?.[1];
		if (parts.length > 1) return [[`#ui/${name}`, [["*", rootAlias ?? namespace]]]];

		const exported = specifiers
			.map((s) => s.at(-1)!)
			.filter((n) => isPascalCase(n) && n !== "Root");
		const component = exported.includes(namespace) ? namespace : exported[0];
		return component ? [[`#ui/${name}`, [component]]] : [];
	});
	return Object.fromEntries(entries);
}

/**
 * The commit the wiki's links to the source point at (`#wiki/parts/github.ts`): the code the pages
 * were built with. `develop` where there's no git (a build from an archive).
 */
const wikiCommit = (() => {
	try {
		return execSync("git rev-parse HEAD", {
			cwd: import.meta.dirname,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		return "develop";
	}
})();

/** What Chromium logs when a ResizeObserver's notifications wait for the next frame. */
const resizeObserverLoop = "ResizeObserver loop completed with undelivered notifications.";

/** The unit tests that run in Node (`*.svelte.spec.ts` run in the browser). */
const serverSpecs = {
	// Worker threads start faster than forked processes: `vitest doctor` measured 16% off.
	pool: "threads" as const,
	environment: "node",
	// The test clock, at `TEST_NOW` if set (src/tests/clock/clock.ts), and Temporal (see the file).
	setupFiles: ["./src/tests/clock/register.ts", "./src/tests/unit/temporal-setup.ts"],
	include: [
		"src/tests/unit/**/*.{test,spec}.{js,ts}",
		"src/modules/*/tests/unit/**/*.{test,spec}.{js,ts}",
		"scripts/**/*.spec.ts",
	],
	// (The end-to-end tests are in `tests/e2e/` folders, which these globs don't reach.)
	exclude: [
		"src/tests/unit/**/*.svelte.{test,spec}.{js,ts}",
		"src/modules/*/tests/unit/**/*.svelte.{test,spec}.{js,ts}",
	],
};

/** The Node specs, with their source without comments (so a comment that explains a mock counts for nothing). */
const nodeSpecs = globSync(serverSpecs.include, { exclude: serverSpecs.exclude }).map((file) => ({
	file,
	code: readFileSync(file, "utf8")
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/(^|[^:])\/\/.*$/gm, "$1"),
}));

/**
 * The Node specs that run the app's server code as a tenant on a seeded copy of the demo database
 * (the `server-harness` project): those that import the server spec harness
 * (`src/tests/unit/lib/server/harness/`, see docs/agents/tests.md). Each file gets a database of
 * its own, so they don't share modules either. Found from the source, like the isolated ones.
 */
const harnessSpecs = nodeSpecs.filter(({ code }) => code.includes("#unit/lib/server/harness/"));
const harnessServerSpecs = harnessSpecs.map(({ file }) => file);

// Vitest applies tags after loading each file and its database. For `pnpm test:fast`, load only
// files that can contain the tag. Keep all harness files out of the other projects either way.
const fastSpecs = harnessSpecs.filter(({ code }) => /\bfast\b/.test(code)).map(({ file }) => file);

/**
 * The other Node specs that need modules of their own: those that replace a module with
 * `vi.mock()` (or friends), themselves or in a `*.mocks.test-support.ts` they import. Most specs share their worker's modules (the `server-shared` project),
 * but a mock reaches only what imports the mocked module after it's registered: in a shared worker
 * an earlier file has already imported those against the real one, so the mock would miss, and it
 * would leak into the next file. Found from the source, so a new spec lands in the right project.
 */
const isolatedServerSpecs = nodeSpecs
	.filter(
		({ file, code }) =>
			/\bvi\.(mock|doMock|unmock|resetModules)\(|\.mocks\.test-support\.ts"/.test(code) &&
			!harnessServerSpecs.includes(file),
	)
	.map(({ file }) => file);

/** The brand everything here is built for: `BRAND`, or Fieldworks. A wrong one stops the build here. */
const brand = chosenBrand(import.meta.dirname);

/**
 * The mobile app's bundle (`ADAPTER=mobile`, `pnpm build:mobile`): one empty page and the
 * scripts of the portals and the office, which run in the app's webview and call the brand's server, or `MOBILE_BACKEND`. See
 * docs/agents/mobile.md.
 */
const mobile =
	process.env.ADAPTER === "mobile"
		? mobileBackend(process.env.MOBILE_BACKEND ?? brand.server)
		: undefined;

/** Every build gets its brand's assets. Mobile also has its own routes and hooks, and no service worker. */
const kitOptions = () => {
	const assets = brandAssets(import.meta.dirname, brand);
	if (!mobile) return { files: { assets } };
	return {
		files: {
			assets,
			routes: linkMobileRoutes(import.meta.dirname),
			hooks: { client: "src/mobile/hooks.client.ts", server: "src/mobile/hooks.server.ts" },
		},
		outDir: ".svelte-kit/mobile",
		serviceWorker: { register: false },
		// The bundle is as new as the installed app: there's no newer one to load.
		version: { pollInterval: 0 },
	};
};

// Kit calls loadEnv with an empty prefix. Vite's Node client reports even
// the runner ID and the task's absolute PATH as inputs. Use the explicit
// environment below for this check, alongside the project's .env files.
const appCheckCache = {
	env: [
		"CI",
		"TZ",
		"NODE_OPTIONS",
		"NODE_ENV",
		"ADAPTER",
		"BRAND",
		"MOBILE_BACKEND",
		"PUBLIC_*",
		"VITE_*",
	],
	input: [
		"src/**",
		"scripts/**",
		"brands/**",
		"cloudflare/**/*.ts",
		"messages/**/*.json",
		"project.inlang/settings.json",
		"*.ts",
		"*.json",
		"pnpm-*.yaml",
		"patches/**",
		".env*",
		".svelte-kit/types/**",
		"!**/.DS_Store",
	],
};

export default defineConfig({
	define: {
		__WIKI_COMMIT__: JSON.stringify(wikiCommit),
		__BRAND__: JSON.stringify(publicBrand(brand)),
		__MOBILE_BACKEND__: JSON.stringify(mobile ?? null),
	},
	run: {
		cache: {
			scripts: true,
			tasks: true,
		},
		tasks: {
			// A directory scan sees different local tools and build products in every
			// worktree. Fingerprint the files the checks use, including generated types.
			"check:style": {
				command: "vp check",
				cache: {
					input: [
						"**/*",
						"!**/node_modules/**",
						"!.git/**",
						"!.claude/**",
						"!.agents/**",
						"!.github/**",
						"!.opencode/**",
						"!**/.DS_Store",
						"!.codegraph/**",
						"!.vscode/mcp.json",
						"!src-tauri/{target,gen}/**",
						"!{build,build-mobile,.wrangler,.photos,.trial*,.mutator,.bug-reports}/**",
						"!*.db*",
						"!.dev.vars",
						"!.svelte-kit/**",
						".svelte-kit/types/**",
						// Only settings.json is tracked. Inlang writes its own metadata.
						"!project.inlang/{cache,.lix}/**",
						"!project.inlang/{.gitignore,.meta.json,README.md}",
					],
				},
			},
			"check:app": {
				command: "env -u VP_RUN_NODE_CLIENT_PATH svelte-check --tsgo-experimental-api",
				cache: appCheckCache,
			},
			"compile-messages": {
				command: [
					"paraglide-js compile",
					`--project ${paraglideOptions.project}`,
					`--outdir ${paraglideOutdirs["locale-modules"]}`,
					`--strategy ${paraglideOptions.strategy.join(" ")}`,
					"--emit-ts-declarations --output-structure locale-modules --silent",
				].join(" "),
				// Paraglide reads its existing output to avoid rewriting unchanged files.
				// Cache the complete directory, including files it didn't write this time.
				cache: {
					input: [
						"pnpm-lock.yaml",
						"project.inlang/settings.json",
						"messages/**/*.json",
						"src/modules/*/messages/**/*.json",
					],
					output: [`${paraglideOutdirs["locale-modules"]}/**`],
				},
			},
		},
	},
	staged: {
		"*": "vp check --fix",
	},
	fmt: {
		useTabs: true,
		// trailingComma: 'none',
		// printWidth: 100,
		svelte: true,
		sortImports: true,
		sortTailwindcss: {
			stylesheet: "./src/routes/layout.css",
			functions: ["cn", "tv"],
		},
		ignorePatterns: [
			".agents/",
			".claude/",
			".github/",
			".opencode/",
			"src/lib/paraglide/",
			"src/auto-imports.d.ts",
			// generated by drizzle-kit
			"drizzle/",
			"cloudflare/migrations/",
			// generated by `wrangler types`
			"cloudflare/worker-configuration.d.ts",
		],
	},
	lint: {
		jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
		rules: {
			"vite-plus/prefer-vite-plus-imports": "error",
			// Flags APIs marked @deprecated in their types (e.g. SvelteKit 3's replaceState).
			"typescript/no-deprecated": "error",
		},
		ignorePatterns: [
			"src/lib/paraglide/",
			"src/auto-imports.d.ts",
			"cloudflare/migrations/",
			"cloudflare/worker-configuration.d.ts",
		],
		// Type errors are reported by svelte-check, which understands .svelte files;
		// tsgolint's typeCheck doesn't and would flag every .svelte import.
		options: { typeAware: true, typeCheck: false },
	},
	resolve: {
		alias: {
			// SvelteKit's client runtime, which keeps the page's active queries (`query_map`): the
			// service worker experiment refreshes the one whose answer changed by its key
			// (`src/routes/(app)/swr-worker.ts`). Internal, so it may move in another SvelteKit version.
			"$kit-client": fileURLToPath(
				new URL("../runtime/client/client.js", import.meta.resolve("@sveltejs/kit")),
			),
		},
	},
	// The dev server pre-bundles the dependencies it finds by scanning from the routes (SvelteKit's
	// entries), but the shadcn-svelte components are auto-imported (see `shadcnImports`), so the
	// scan doesn't reach them or what they import (e.g. their icons). Those were found on the first
	// page that used them, after the deps cache was cleared: Vite then pre-bundled them again and
	// reloaded the page. Scanning the components, and the modules' manifests (their nav icons), finds
	// them up front. The wiki's parts and shell (`src/wiki`) are imported by the pages, which are
	// loaded on demand, so they need the same.
	optimizeDeps: {
		entries: [
			"src/lib/**/*.svelte",
			"src/modules/**/*.svelte",
			"src/modules/*/module.ts",
			"src/wiki/**/*.svelte",
		],
		// The code scanner loads it on demand, which the scan misses.
		include: ["barcode-detector/ponyfill"],
	},
	plugins: lazyPlugins(() => [
		modulesPlugin(import.meta.dirname),
		mobile ? mobileBackendPlugin(mobile) : undefined,
		// The wiki's pages' front-matter, for its registry, sidebar and search (scripts/wiki-pages.ts).
		wikiPagesPlugin(import.meta.dirname),
		// The tables and the modules' places the wiki's diagrams draw (scripts/wiki-app.ts).
		wikiAppPlugin(import.meta.dirname),
		AutoImport({
			include: [/\.svelte$/, /\.svelte\?svelte/, /\.ts$/],
			// Paraglide's messages (`m.title()`), and the shadcn-svelte components.
			imports: { "#lib/paraglide/messages.js": ["m"], ...shadcnImports() },
			dts: "./src/auto-imports.d.ts",
			dtsMode: "overwrite",
		}),
		tailwindcss(),
		sveltekit({
			extensions: [".svelte", ".md"],
			// The wiki's pages (`src/wiki/pages`), their `##` headings with ids and listed in their
			// front-matter, for the wiki's search (`scripts/wiki-headings.ts`).
			preprocess: [mdsvex(wikiMdsvex)],
			// mdsvex 0.12 still writes `<script context="module">` for a page's front-matter, which
			// Svelte 5 calls deprecated: a warning per wiki page per compile, in every build, dev
			// server and test run, about code nobody can change here. Only that warning, only in `.md`.
			onwarn: (warning, handle) => {
				if (warning.code === "script_context_deprecated" && warning.filename?.endsWith(".md"))
					return;
				handle(warning);
			},
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes("node_modules") ? undefined : true,
				experimental: { async: true },
			},

			// `ADAPTER=cloudflare` (`pnpm build:cloudflare`) builds for Cloudflare, where the app deploys:
			// see `cloudflare/entry.ts`; adapter-auto otherwise, for `vp preview`. See "Deploying" in README.md.
			adapter:
				process.env.ADAPTER === "cloudflare"
					? cloudflareAdapter({ config: "cloudflare/adapter.wrangler.jsonc" })
					: mobile
						? staticAdapter({ pages: "build-mobile", fallback: "index.html" })
						: autoAdapter(),
			...kitOptions(),
			experimental: { remoteFunctions: true, forkPreloads: true },
		}),

		// Every Vite instance compiles the messages when it starts: a production build a module per
		// message into `.svelte-kit/paraglide`, anything else (the dev server, each Vitest project) a
		// module per language into `src/lib/paraglide`, with the options `pnpm generate` uses too. So
		// the writers of a folder agree, and leave it as they found it: one that swapped the folder's
		// ~2,900 modules for 6, or back, broke what was reading it (a dev server, the tests, another
		// build). `paraglideOutput` points `#lib/paraglide/…` at the folder. See scripts/paraglide.ts.
		paraglideOutput(import.meta.dirname),
		// In the fast run Vite Task already checked the same inputs. Paraglide's own
		// plugin cache contains absolute paths and always misses in a fresh worktree.
		process.env.PARAGLIDE_PREBUILT === "true" && paraglideOutputStructure() === "locale-modules"
			? undefined
			: paraglideVitePlugin({
					...paraglideOptions,
					strategy: [...paraglideOptions.strategy],
					outputStructure: paraglideOutputStructure(),
					outdir: paraglideOutdirs[paraglideOutputStructure()],
					// The type check reads the dev layout's (`pnpm generate` writes them too).
					emitTsDeclarations: paraglideOutputStructure() === "locale-modules",
				}),
	]),
	test: {
		expect: { requireAssertions: true },
		tags: [{ name: "fast", description: "Core workflows on the seeded database" }],
		// Keeps the transformed modules on disk between runs. Vitest 5.0.1 overflowed the stack reading
		// back the messages (`patches/vitest@5.0.1.patch`; docs/agents/tests.md).
		fsModuleCache: true,
		// Chromium's benign notice when a ResizeObserver's callback resizes what it observes (the
		// data table's sticky columns, measured as they render, in the client project): not a
		// failure, so not printed. Only that message; everything else a test logs still is. Vitest
		// reads this option at the root only, not per project.
		onConsoleLog: (log, type) =>
			!(type === "stderr" && log.trim() === `[Error: ${resizeObserverLoop}]`),
		projects: [
			{
				extends: "./vite.config.ts",
				// Vite pre-bundles the dependencies it finds by scanning the test files' imports, but the
				// shadcn-svelte components are auto-imported (see `shadcnImports`), so the scan doesn't
				// reach them or what they import (e.g. their icons). Those would be found mid-run, after
				// the deps cache was cleared (e.g. by a change to the lockfile): Vite then pre-bundles
				// them again and reloads the browser, which fails the test files that were loading
				// ("Failed to fetch dynamically imported module", an iframe that isn't ready, or a second
				// copy of Svelte's runtime). Scanning the components as well finds them up front. These
				// entries replace the default ones, so they name the test files too, and every component
				// in `src/lib` (not only `ui/`: e.g. the data table's own icons), and the wiki's parts
				// (`src/wiki`: their icons, found mid-run, failed the first run that used them).
				optimizeDeps: {
					entries: [
						"src/tests/unit/**/*.svelte.{test,spec}.{js,ts}",
						"src/modules/*/tests/unit/**/*.svelte.{test,spec}.{js,ts}",
						"src/routes/**/*.svelte",
						"src/lib/**/*.svelte",
						"src/modules/**/*.svelte",
						"src/modules/*/module.ts",
						"src/wiki/**/*.svelte",
					],
				},
				test: {
					name: "client",
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: "chromium", headless: true }],
					},
					// Each click or keypress is a round trip from the page through Vitest to Playwright. In
					// `pnpm test`, beside the other projects, those took ten times as long as alone (a test
					// of 0.4 s took 7 s), and a few tests of four or five steps passed the browser's default
					// of 15 s (bulk-action-bar's, data-table's, error-boundary's; 2026-11-18): as long as e2e.
					testTimeout: 30_000,
					include: [
						"src/tests/unit/**/*.svelte.{test,spec}.{js,ts}",
						"src/modules/*/tests/unit/**/*.svelte.{test,spec}.{js,ts}",
					],
					// Server code (`server/` folders, also the modules') doesn't run in the browser.
					exclude: ["src/tests/unit/**/server/**", "src/modules/*/tests/unit/**/server/**"],
					setupFiles: [
						"./src/tests/unit/temporal-setup.ts",
						"./src/tests/unit/vitest-setup-client.ts",
					],
				},
			},

			{
				extends: "./vite.config.ts",
				test: {
					name: "server-shared",
					...serverSpecs,
					exclude: [...serverSpecs.exclude, ...isolatedServerSpecs, ...harnessServerSpecs],
					// The files share their worker's modules, evaluated once, instead of each importing
					// them anew: about a third off these files' run.
					isolate: false,
					// Undoes a file's `vi.stubGlobal()` and `vi.stubEnv()`, which would otherwise outlive it
					// into the next file of its worker.
					unstubGlobals: true,
					unstubEnvs: true,
				},
			},

			{
				extends: "./vite.config.ts",
				test: { name: "server-isolated", ...serverSpecs, include: isolatedServerSpecs },
			},

			{
				extends: "./vite.config.ts",
				test: {
					name: "server-harness",
					...serverSpecs,
					include: process.argv.includes("--tagsFilter=fast") ? fastSpecs : harnessServerSpecs,
					// The seeded demo database, made once per run, and a copy of it for each file.
					globalSetup: ["src/tests/unit/lib/server/harness/global-setup.ts"],
					setupFiles: [...serverSpecs.setupFiles, "./src/tests/unit/lib/server/harness/setup.ts"],
					// A file's first call imports the app's server code and its remote functions: fast
					// alone, but past Vitest's 5 s beside the whole suite.
					testTimeout: 20_000,
				},
			},

			// How well the assistant drafts: its scorers and datasets, and the paid live runs. Run by hand
			// (`pnpm test:evaluation`), so there only when asked for, by name or by file.
			...(process.argv.some((arg) => arg.includes("evaluation"))
				? [
						{
							extends: "./vite.config.ts" as const,
							test: {
								name: "evaluation",
								...serverSpecs,
								include: ["src/tests/evaluation/**/*.spec.ts"],
							},
						},
					]
				: []),

			{
				// End-to-end: drives the app in a browser, against servers with fresh, seeded databases
				// (see src/tests/e2e/global-setup.ts).
				test: {
					name: "e2e",
					environment: "node",
					include: ["src/tests/e2e/**/*.test.ts", "src/modules/*/tests/e2e/**/*.test.ts"],
					// Skipped unless asked for (`REPRO_SKELETONS=1`), so not even collected otherwise.
					exclude: [
						"**/node_modules/**",
						...(process.env.REPRO_SKELETONS ? [] : ["src/tests/e2e/skeletons.repro.test.ts"]),
					],
					globalSetup: ["src/tests/e2e/global-setup.ts"],
					setupFiles: ["./src/tests/clock/register.ts", "./src/tests/unit/temporal-setup.ts"],
					// One app and database per worker. `E2E_DEV=1` has a single dev server, which the
					// files share, so they take turns.
					maxWorkers: "60%",
					// After the unit and component tests (and needed for its own `maxWorkers`).
					sequence: { groupOrder: 1 },
					fileParallelism: !process.env.E2E_DEV,
					testTimeout: 30_000,
					hookTimeout: 60_000,
					// Polls wait up to 10 s, not Vitest's 1 s: a server-side table's debounced search or
					// filter, answered under the load of a full run, can take longer than that.
					expect: { requireAssertions: true, poll: { timeout: 10_000 } },
				},
			},
		],
	},
});
