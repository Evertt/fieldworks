/**
 * Svelte drops the whitespace at the start of a block, so a dot on the line after `{#if …}` that
 * follows text directly sticks to it: "Paid· Needs approval". Such a dot is written as an
 * expression with its spaces: `{#if x}{" · " + x}{/if}`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../../..");

/** The lines of `source` with a block right after text or a value, that starts with a dot. */
const stuckDots = (source: string) =>
	[...source.matchAll(/\S\{#if [^\n]*\}\s*·/g)].map(
		({ index }) => source.slice(0, index).split("\n").length,
	);

test("a dot at the start of a block keeps its space", () => {
	const found = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".svelte"))
		.flatMap((file) =>
			stuckDots(readFileSync(join(root, "src", file), "utf8")).map((line) => `src/${file}:${line}`),
		);
	expect(found).toEqual([]);
	expect(stuckDots("{a}{#if b}\n\t· {b}{/if}\n{a}\n{#if b}\n\t· {b}{/if}")).toEqual([1]);
});
