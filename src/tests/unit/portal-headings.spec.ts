/**
 * Each page of the three phone portals (the customer's, the engineer's and the planner's, the
 * modules' pages and the error pages included) has one `<h1>`, that of the app bar they share
 * (`#lib/shells/app-bar.svelte`), whichever of its branches is shown: while it loads, when it
 * failed, and with its record. A component on it that titles itself (`PageBanner`, a site's report)
 * is told `heading="h2"`. Only the QR scanner is without the app bar: it covers the screen, with a
 * heading and a way to close of its own.
 *
 * Read from the sources: the page's markup and that of our components in it, where an `{#if}`, an
 * `{#await}` and a boundary's `pending` and `failed` are alternatives of each other. Run on made-up
 * pages too, to show it counts what it should.
 */
import { existsSync, globSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";

import { type AST, parse } from "svelte/compiler";
import { describe, expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../../..");

const appBar = "src/lib/shells/app-bar.svelte";
const scanner = "src/routes/qr-scanner.svelte";
const codeScanner = "src/lib/components/code-scanner.svelte";

/** The portals' pages (the modules' by their source, not the generated route). */
const pageGlobs = {
	customer: [
		"src/routes/(mobile)/(customer)/portal/**/+page.svelte",
		"src/routes/(mobile)/(customer)/+error.svelte",
		"src/modules/*/routes/(mobile)/(customer)/**/+page.svelte",
	],
	engineer: [
		"src/routes/(mobile)/(engineer)/my/**/+page.svelte",
		"src/routes/(mobile)/(engineer)/+error.svelte",
		"src/modules/*/routes/(mobile)/(engineer)/**/+page.svelte",
	],
	planner: [
		"src/routes/(mobile)/(planner)/planner/**/+page.svelte",
		"src/routes/(mobile)/(planner)/+error.svelte",
		"src/modules/*/routes/(mobile)/(planner)/**/+page.svelte",
	],
};

const aliases: [string, string][] = [
	["#lib/", "src/lib/"],
	["#modules/", "src/modules/"],
	["#routes/", "src/routes/"],
];

/** The project path an import names from `from` (a project path), if it's one of ours. */
function resolved(from: string, specifier: string): string | undefined {
	const alias = aliases.find(([prefix]) => specifier.startsWith(prefix));
	if (alias) return alias[1] + specifier.slice(alias[0].length);
	if (specifier.startsWith(".")) return posix.normalize(posix.join(posix.dirname(from), specifier));
	return undefined;
}

const read = (path: string) =>
	existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "";

/** The components `source` (at `path`) imports, by their local name: their project paths. */
function componentsOf(path: string, source: string): Map<string, string> {
	const found = new Map<string, string>();
	for (const [, name, specifier] of source.matchAll(/import\s+(\w+)\s+from\s+"([^"]+\.svelte)"/g)) {
		const target = resolved(path, specifier);
		if (target) found.set(name, target);
	}
	for (const [, names, specifier] of source.matchAll(
		/import\s*\{([^}]+)\}\s*from\s*"([^"]+\.ts)"/g,
	)) {
		const barrel = resolved(path, specifier);
		if (!barrel) continue;
		const exports = read(barrel);
		for (const raw of names.split(",")) {
			const name = raw.trim().split(/\s+as\s+/)[0];
			const [, file] =
				exports.match(
					new RegExp(`export\\s*\\{\\s*default as ${name}\\s*\\}\\s*from\\s*"([^"]+)"`),
				) ?? [];
			const target = file && resolved(barrel, file);
			if (target) found.set(name, target);
		}
	}
	return found;
}

/** What names the `<h1>`s of one way a page can look: `AppBar`, a component's name or `<h1>`. */
type Headings = string[];

/** Each of `all` once. */
const distinct = (all: Headings[]) => [
	...new Map(all.map((headings) => [headings.join(), headings])).values(),
];

/** Whether a component titles itself by a `heading` that is `"h1"` unless it's told otherwise. */
const titlesByDefault = (source: string) => /\bheading\s*=\s*"h1"/.test(source);

const isSnippet = (node: AST.Fragment["nodes"][number]): node is AST.SnippetBlock =>
	node.type === "SnippetBlock";

/**
 * The `<h1>`s a page renders, for each way it can look, read with `componentAt` for its
 * components. `within` are the components it's in, which one that renders itself isn't read again for.
 */
function headingsOf(
	path: string,
	source: string,
	componentAt: (path: string) => string = read,
	within: readonly string[] = [],
): Headings[] {
	const components = componentsOf(path, source);
	const { fragment } = parse(source, { modern: true });
	const snippets = new Map(
		fragment.nodes.filter(isSnippet).map((snippet) => [snippet.expression.name, snippet.body]),
	);

	/** What's in `nodes` together: each way of the one with each way of the next. */
	const together = (nodes: AST.Fragment["nodes"]): Headings[] =>
		nodes.reduce<Headings[]>(
			(before, node) =>
				distinct(before.flatMap((one) => ofNode(node).map((other) => [...one, ...other]))),
			[[]],
		);
	const either = (...branches: (AST.Fragment | null | undefined)[]) =>
		distinct(branches.flatMap((branch) => together(branch?.nodes ?? [])));

	/** A boundary's content, or its `pending` or `failed` in its place. */
	const inside = ({ nodes }: AST.Fragment): Headings[] => {
		const instead = nodes
			.filter(isSnippet)
			.filter(({ expression }) => ["pending", "failed"].includes(expression.name));
		return distinct([
			...together(nodes.filter((node) => !instead.some((snippet) => snippet === node))),
			...instead.flatMap(({ body }) => together(body.nodes)),
		]);
	};

	const ofComponent = (node: AST.Component): Headings[] => {
		const target = components.get(node.name);
		// Its other snippets are rendered in it.
		const children = distinct(
			inside({
				...node.fragment,
				nodes: node.fragment.nodes.flatMap((child) =>
					isSnippet(child) && !["pending", "failed"].includes(child.expression.name)
						? child.body.nodes
						: [child],
				),
			}),
		);
		let own: Headings[] = [[]];
		if (target === appBar || target === scanner) own = [[node.name]];
		else if (target && !within.includes(target)) {
			const component = componentAt(target);
			if (titlesByDefault(component)) {
				const { start, end } = node;
				const tag = source.slice(start, node.fragment.nodes[0]?.start ?? end);
				if (!/\bheading="h2"/.test(tag)) own = [[node.name]];
			} else if (component) {
				own = headingsOf(target, component, componentAt, [...within, target]).map((headings) =>
					headings.map((heading) => (heading === "<h1>" ? node.name : heading)),
				);
			}
		}
		return distinct(own.flatMap((one) => children.map((other) => [...one, ...other])));
	};

	const ofNode = (node: AST.Fragment["nodes"][number]): Headings[] => {
		switch (node.type) {
			case "IfBlock":
				return either(node.consequent, node.alternate);
			case "EachBlock":
				return either(node.body, node.fallback);
			case "AwaitBlock":
				return either(...[node.pending, node.then, node.catch].filter((branch) => branch !== null));
			case "KeyBlock":
				return together(node.fragment.nodes);
			case "SvelteBoundary":
				return inside(node.fragment);
			case "Component":
				return ofComponent(node);
			case "RenderTag": {
				const call =
					node.expression.type === "ChainExpression" ? node.expression.expression : node.expression;
				const name =
					call.type === "CallExpression" && call.callee.type === "Identifier" && call.callee.name;
				return together((name && snippets.get(name)?.nodes) || []);
			}
			case "RegularElement": {
				const children = together(node.fragment.nodes);
				return node.name === "h1" ? children.map((inner) => ["<h1>", ...inner]) : children;
			}
			// Rendered where a `{@render}` says.
			case "SnippetBlock":
				return [[]];
			default:
				return "fragment" in node && node.type !== "SvelteHead"
					? together(node.fragment.nodes)
					: [[]];
		}
	};

	return together(fragment.nodes);
}

describe.each(Object.entries(pageGlobs))("the %s portal's pages", (_portal, globs) => {
	const pages = globs.flatMap((pattern) => globSync(pattern, { cwd: root }));

	test("are found", () => {
		expect(pages.length).toBeGreaterThan(5);
	});

	test("each have one <h1>, the app bar's, however they look", () => {
		const wrong = pages.flatMap((path) => {
			const source = read(path);
			const shared = [...componentsOf(path, source)].some(([, target]) => target === scanner)
				? "QrScanner"
				: "AppBar";
			return headingsOf(path, source)
				.filter((headings) => headings.join() !== shared)
				.map((headings) => `${path}: ${headings.join(", ") || "none"}`);
		});
		expect(wrong).toEqual([]);
	});
});

test("the shared app bar renders exactly one heading", () => {
	expect(headingsOf(appBar, read(appBar))).toEqual([["<h1>"]]);
});

test("the QR scanner has a heading and a way to close of its own", () => {
	const source = read(scanner);
	expect(source).toContain('heading="h1"');
	expect(source).toContain("{onclose}");
	const camera = read(codeScanner);
	expect(camera.match(/<svelte:element this=\{heading\}/g)).toHaveLength(1);
	expect(camera).toContain("aria-label={m.common_scan_close()}");
});

describe("headingsOf", () => {
	const components: Record<string, string> = {
		"src/lib/components/page-banner.svelte": `<script>let { heading = "h1" } = $props();</script><svelte:element this={heading} />`,
		"src/lib/components/card.svelte": `<div><h2>{title}</h2></div>`,
		"src/lib/errors/error-boundary.svelte": `<svelte:boundary>{@render children()}</svelte:boundary>`,
		"src/lib/customers/sites/site-report.svelte": `<h1>Report</h1>`,
		"src/lib/customers/components.ts": `export { default as SiteReport } from "./sites/site-report.svelte";`,
		"src/routes/(mobile)/(planner)/planner/x/detail.svelte": `<script>import AppBar from "#lib/shells/app-bar.svelte";</script><AppBar title="x" />`,
	};
	const at = (path: string) => components[path] ?? "";
	const page = (body: string) =>
		`<script>
	import AppBar from "#lib/shells/app-bar.svelte";
	import PageBanner from "#lib/components/page-banner.svelte";
	import Card from "#lib/components/card.svelte";
	import ErrorBoundary from "#lib/errors/error-boundary.svelte";
	import { SiteReport } from "#lib/customers/components.ts";
	import Detail from "./detail.svelte";
</script>
${body}`;
	const path = "src/routes/(mobile)/(planner)/planner/x/+page.svelte";
	const count = (body: string) => headingsOf(path, page(body), at);

	test("counts the app bar, the page's own and a component's that titles itself", () => {
		expect(count(`<AppBar title="x" />`)).toEqual([["AppBar"]]);
		expect(count(`<AppBar title="x" /><div><h1>More</h1></div>`)).toEqual([["AppBar", "<h1>"]]);
		expect(count(`<AppBar title="x" />\n<PageBanner\n\ttitle="y"\n/>`)).toEqual([
			["AppBar", "PageBanner"],
		]);
		// Through a barrel.
		expect(count(`<AppBar title="x" /><SiteReport {report}></SiteReport>`)).toEqual([
			["AppBar", "SiteReport"],
		]);
	});

	test('not a component told heading="h2", one without an <h1>, nor a comment', () => {
		expect(
			count(
				`<AppBar title="x" />\n<PageBanner\n\theading="h2"\n\tonclick={() => go()}\n/><Card /><!-- <h1> -->`,
			),
		).toEqual([["AppBar"]]);
	});

	test("takes branches for alternatives, and tells one without a heading", () => {
		const boundary = (pending: string) =>
			`{#if created}<ErrorBoundary><Detail />
			{#snippet pending()}${pending}{/snippet}
			{#snippet failed()}<AppBar title="Failed" />{/snippet}
			</ErrorBoundary>{:else}<Detail />{/if}`;
		expect(count(boundary(`<AppBar title="Loading" />`))).toEqual([["AppBar"]]);
		expect(count(boundary(`<p>Loading</p>`))).toEqual([["AppBar"], []]);
		expect(count(`<AppBar title="x" />{#if more}<h1>More</h1>{/if}`)).toEqual([
			["AppBar", "<h1>"],
			["AppBar"],
		]);
	});
});
