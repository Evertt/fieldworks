import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

import { findContributionFiles } from "./extensions.ts";
import { readManifest } from "./manifest.ts";
import { byName, isGenerated, type ModuleFolder, walk } from "./shared.ts";

const MODULE_ID = /^[a-z][a-z0-9-]*$/;

/**
 * The folders under `src/modules` with a `module.ts`, and what's wrong with the ones without. The
 * `leftovers` are the files of those that hold only what the generator wrote (relative to `root`):
 * git leaves them, being ignored, when it switches to a branch without the module.
 */
export function discoverModules(root: string, locales: string[]) {
	const modulesDir = join(root, "src/modules");
	const modules: ModuleFolder[] = [];
	const problems: string[] = [];
	const leftovers: string[] = [];
	if (!existsSync(modulesDir)) return { modules, problems, leftovers };

	const folders = readdirSync(modulesDir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.toSorted(byName);
	for (const id of folders) {
		const dir = join(modulesDir, id);
		if (!existsSync(join(dir, "module.ts"))) {
			const files = walk(dir).filter((file) => !posix.basename(file).startsWith("."));
			if (files.every((file) => isGenerated(join(dir, file)))) {
				leftovers.push(...files.map((file) => `src/modules/${id}/${file}`));
			} else {
				problems.push(`src/modules/${id} has no module.ts, so it isn't a module.`);
			}
			continue;
		}
		if (!MODULE_ID.test(id)) {
			problems.push(`src/modules/${id}: a module's folder name is its id: ${MODULE_ID}.`);
		}
		const hasFile = (path: string) => existsSync(join(dir, path));
		const sections = (locale: string) =>
			walk(join(dir, "messages", locale))
				.filter((file) => !file.includes("/") && file.endsWith(".json"))
				.map((file) => file.slice(0, -".json".length));
		const { problems: manifestProblems, ...manifest } = readManifest(
			readFileSync(join(dir, "module.ts"), "utf8"),
		);
		for (const problem of manifestProblems)
			problems.push(`src/modules/${id}/module.ts: ${problem}`);
		modules.push({
			id,
			...manifest,
			routeFiles: walk(join(dir, "routes")).filter((file) => posix.basename(file).startsWith("+")),
			// (The module's specs, test harnesses and end-to-end tests are in its `tests/` folder, which
			// the generator never reads: only `routes/`, the contributions', `skeletons/`, `messages/`, ...)
			...findContributionFiles(dir),
			skeletonFiles: walk(join(dir, "skeletons"))
				.filter((file) => file.endsWith(".svelte"))
				.map((file) => `skeletons/${file}`),
			server: {
				index: hasFile("server/index.ts"),
				schema: hasFile("server/schema.ts"),
				seed: hasFile("server/seed.ts"),
			},
			messages: Object.fromEntries(locales.map((locale) => [locale, sections(locale)])),
		});
	}
	return { modules, problems, leftovers };
}
