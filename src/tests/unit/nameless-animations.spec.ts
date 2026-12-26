/**
 * The build's CSS minifier (Lightning CSS) turns an `animation` shorthand without a name in it, for a
 * rule elsewhere to name (`animation: 0.35s ease both`), into `animation: none`: it works in
 * development, and in a build nothing moves. Such a rule sets `animation-duration` and the like.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../../..");

/** The words of a shorthand that aren't its name. */
const others =
	/^(?:-?[\d.]+m?s|[\d.]+|infinite|linear|ease(?:-in)?(?:-out)?|step-(?:start|end)|normal|reverse|alternate(?:-reverse)?|forwards|backwards|both|running|paused|!important)$/;

/** The lines of `source` with an `animation` that names none. */
const nameless = (source: string) =>
	[...source.matchAll(/(?<![\w-])animation:([^;{}]+);/g)]
		.filter(({ 1: value }) =>
			value
				.replaceAll(/(?:cubic-bezier|steps|linear)\([^)]*\)/g, "")
				.trim()
				.split(/[\s,]+/)
				.every((word) => others.test(word)),
		)
		.map(({ index }) => source.slice(0, index).split("\n").length);

test("an animation shorthand has a name in it", () => {
	const found = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
		.filter((file) => /\.(?:css|svelte)$/.test(file))
		.flatMap((file) =>
			nameless(readFileSync(join(root, "src", file), "utf8")).map((line) => `src/${file}:${line}`),
		);
	expect(found).toEqual([]);
	expect(
		nameless(
			"a {\n\tanimation: 0.35s cubic-bezier(0.3, 0.7, 0, 1) both;\n}\nb { animation: in 1s; }\nc { animation: none; }",
		),
	).toEqual([2]);
});
