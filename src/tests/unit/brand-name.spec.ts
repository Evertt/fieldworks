import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../../..");

test("the app's name comes from the brand in every language", () => {
	const files = globSync(
		["messages/**/*.json", "src/modules/*/messages/**/*.json", "src/**/*.{ts,svelte,html,css}"],
		{
			cwd: root,
			exclude: [
				"messages/*/wiki.json",
				"src/wiki/**",
				"src/routes/(wiki)/**",
				"src/lib/server/db/demo.ts",
				"src/**/seed/**",
				"src/modules/*/server/seed.ts",
				"src/**/tests/**",
				"**/*.{test,spec}.ts",
				"src/lib/paraglide/**",
			],
		},
	);
	const offences: string[] = [];
	for (const path of files) {
		const source = readFileSync(join(root, path), "utf8");
		if (!source.includes("Fieldworks")) continue;
		const code = path.endsWith(".json")
			? source
			: source.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(?<!:)\/\/.*$/gm, (comment) =>
					comment.replace(/[^\n]/g, ""),
				);
		for (const [index, line] of code.split("\n").entries()) {
			if (line.includes("Fieldworks")) offences.push(`${path}:${index + 1}`);
		}
	}
	expect(offences, "use brand.name or pass it to the message as {app}").toEqual([]);
});
