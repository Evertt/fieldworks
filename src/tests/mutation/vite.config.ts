import { existsSync } from "node:fs";

import { defineConfig } from "vite-plus";

import mutation from "../../../mutator.config.ts";
import config from "../../../vite.config.ts";

/**
 * The spec of a source file: `src/lib/dates.ts`'s is `src/tests/unit/lib/dates.spec.ts`, a module's
 * is in its own `tests/unit/` (docs/agents/tests.md, "Where tests go").
 */
function specOf(source: string) {
	const spec = source
		.replace(/^src\/modules\/([^/]+)\//, "src/modules/$1/tests/unit/")
		.replace(/^src\/(?!modules\/)/, "src/tests/unit/")
		.replace(/\.ts$/, ".spec.ts");
	if (!existsSync(spec)) throw new Error(`${source} has no spec of its own: expected ${spec}`);
	return spec;
}

const specs = (mutation.include ?? []).map(specOf);

/** The Node projects of `vite.config.ts` that need no seeded database: never the browser or e2e. */
const projects = ["server-shared", "server-isolated"];

/**
 * What `pnpm test:mutation` runs each mutant against: the files' own specs, with a fixed fast-check
 * seed. Not every spec that happens to load a file: a mutant in `dates.ts` then ran most of the
 * suite and timed out on loading it, which counts as noticed.
 */
export default defineConfig({
	...config,
	test: {
		...config.test,
		projects: config.test?.projects?.flatMap((project) => {
			if (typeof project !== "object" || !("test" in project)) return [];
			const { name, setupFiles = [], include = [], exclude = [] } = project.test ?? {};
			if (typeof name !== "string" || !projects.includes(name)) return [];
			const own =
				name === "server-isolated" ? specs.filter((spec) => include.includes(spec)) : specs;
			if (!own.length) return [];
			const setup = [setupFiles, "./src/tests/mutation/seed.ts"].flat();
			return [{ ...project, test: { ...project.test, include: own, exclude, setupFiles: setup } }];
		}),
	},
});
