/**
 * The brands the app, its website and its server can be built for (docs/plans/white-label.md): each a
 * folder in `brands/`, with `brand.json`, `icon.svg`, `mark.svg` and, for colours of its own,
 * `theme.json`. `BRAND` names the one a build is for. Every brand but `fieldworks` and `acme` is
 * ignored by git, as this repository is public.
 *
 * Reading one checks all of it, so a wrong brand stops the build before anything is made.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { SaxesParser, type SaxesTagPlain } from "saxes";
import * as v from "valibot";

import type { Brand } from "../src/lib/brand.ts";
import { type BuiltInTheme, builtInThemes } from "../src/lib/themes/built-in.ts";

const DEFAULT_BRAND = "fieldworks";

/** A brand as the builds know it: the pages' part, and what only the native app needs. */
export interface BrandDefinition extends Brand {
	/** The browser colour when installed from the web manifest. */
	themeColor: string;
	/** The app's identifier in both stores. Fixed for good once the app is in one. */
	identifier: string;
	/** The origin of the brand's own server. */
	server: string;
	/** The brand's folder, with its images. */
	folder: string;
}

const text = v.pipe(v.string(), v.regex(/\S/, "expected some text"));

// What Java and Kotlin keep to themselves: the identifier is the Android app's package too.
const reserved = new Set(
	(
		"abstract as assert boolean break byte case catch char class const continue default do double " +
		"else enum extends false final finally float for fun goto if implements import in instanceof int " +
		"interface is long native new null object package private protected public return short static " +
		"strictfp super switch synchronized this throw throws transient true try typealias typeof val var " +
		"void volatile when while"
	).split(" "),
);

const isHttpsOrigin = (value: string) =>
	URL.canParse(value) && new URL(value).origin === value && value.startsWith("https://");

const themeNames = [...(Object.keys(builtInThemes) as BuiltInTheme[]), "brand"] as const;
const themeName = v.picklist(themeNames, `expected one of ${themeNames.join(", ")}`);

const brandFile = v.strictObject({
	name: v.pipe(
		text,
		v.maxLength(30, "expected at most 30 characters, as the App Store takes no more"),
		// It's a file's name too (`Acme Service.app`), and goes into XML and mail headers.
		v.regex(
			/^[\p{L}\p{N}]+(?:[ .+-][\p{L}\p{N}]+)*$/u,
			"expected letters and digits, with single spaces, dots, dashes or plus signs between them",
		),
	),
	identifier: v.pipe(
		text,
		v.regex(
			/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*){2,}$/,
			"expected three or more parts of lowercase letters and digits, as in nl.brandname.service",
		),
		v.check(
			(value) => !value.split(".").some((part) => reserved.has(part)),
			"expected no part that is a word of Java's or Kotlin's",
		),
		v.check((value) => value !== "com.tauri.dev", "expected another than Tauri's own example"),
	),
	server: v.pipe(
		text,
		v.check(isHttpsOrigin, "expected an https origin, as in https://service.brandname.nl"),
	),
	mailFrom: v.pipe(text, v.email("expected an email address")),
	themeColor: v.pipe(text, v.regex(/^#[\da-f]{6}$/i, "expected a colour like #0f766e")),
	themes: v.pipe(
		v.array(themeName),
		v.nonEmpty("expected at least one theme"),
		v.check((names) => new Set(names).size === names.length, "expected each theme once"),
	),
	defaultTheme: themeName,
});

// Hexadecimal, or `oklch(lightness chroma hue)`, with or without `/ alpha`: how the app's themes write them.
const amount = String.raw`(?:\d+(?:\.\d+)?|\.\d+)%?`;
const colour = new RegExp(
	String.raw`^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|oklch\(${amount} ${amount} ${amount}(?: / ${amount})?\))$`,
	"i",
);

/** The variables a brand may set: the colours, as one of the app's own themes has them all. */
const colourVariables = Object.entries(builtInThemes.lagoon.vars ?? {})
	.filter(([, value]) => colour.test(value))
	.map(([name]) => name);

// They're written into the page's styles as they are.
const colours = v.pipe(
	v.record(
		v.picklist(colourVariables, "expected a colour variable of src/lib/themes/lagoon.ts"),
		v.pipe(
			v.string(),
			v.regex(colour, "expected a plain colour, as in oklch(0.55 0.2 30) or #b3261e"),
		),
	),
	v.check((set) => Object.keys(set).length > 0, "expected at least one colour"),
);

const themeFile = v.pipe(
	v.strictObject({ label: text, vars: colours, darkVars: colours }),
	// A light colour that dark mode doesn't replace would stay, over the dark ones around it.
	v.check(
		({ vars, darkVars }) => Object.keys(vars).every((name) => name in darkVars),
		"expected darkVars to have every colour that vars has",
	),
);

/** What's wrong with one value, for whoever has to correct the file. */
function problem(issue: v.BaseIssue<unknown>) {
	const field = v.getDotPath(issue);
	if (!field) return issue.message;
	if (issue.expected === "never") return `${field} isn't a field it has`;
	if (issue.input === undefined) return `${field} is missing`;
	const wanted = issue.message.startsWith("expected")
		? issue.message
		: `expected ${issue.expected}`;
	return `${field} is ${JSON.stringify(issue.input)}, ${wanted}`;
}

/** The folders of the brands there are here: git's, and those only this machine has. */
const brandIds = (root: string) =>
	readdirSync(join(root, "brands"), { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map(({ name }) => name)
		.toSorted();

const wrong = (problems: string[]) =>
	new Error(["This brand can't be built:", ...problems].join("\n- "));

/**
 * The other brand that has this identifier, or this server, if there is one. Apps with one identifier
 * would replace each other on a phone; with one server they'd share their accounts and data.
 */
const sharing = (root: string, id: string, field: "identifier" | "server", value: string) =>
	brandIds(root).find((other) => {
		if (other === id) return false;
		try {
			const file = readFileSync(join(root, "brands", other, "brand.json"), "utf8");
			return (JSON.parse(file) as Record<string, unknown>)[field] === value;
		} catch {
			// Not this brand's problem: building the other one says what's wrong with it.
			return false;
		}
	});

/** The brand `id`, checked. Throws with everything that's wrong with it. */
export function readBrand(root: string, id: string): BrandDefinition {
	const ids = brandIds(root);
	if (!ids.includes(id)) {
		throw wrong([`there is no brand "${id}" in brands/, only ${ids.join(", ")}`]);
	}
	const folder = join(root, "brands", id);
	const problems: string[] = [];
	const say = (file: string, what: string) => problems.push(`brands/${id}/${file}: ${what}`);

	function read<Schema extends v.GenericSchema>(file: string, schema: Schema) {
		const path = join(folder, file);
		if (!existsSync(path)) return void say(file, "is missing");
		let content: unknown;
		try {
			content = JSON.parse(readFileSync(path, "utf8"));
		} catch (error) {
			return void say(file, `isn't JSON (${(error as Error).message})`);
		}
		const result = v.safeParse(schema, content);
		if (result.success) return result.output;
		for (const issue of result.issues) say(file, problem(issue));
	}

	// It names the brand's Worker and buckets (`acme-bug-reports`), which take 63 characters.
	if (!/^[a-z][a-z0-9-]{0,38}[a-z0-9]$/.test(id)) {
		problems.push(
			`brands/${id}: expected a name of 2 to 40 lowercase letters, digits and dashes, a letter first`,
		);
	}
	const definition = read("brand.json", brandFile);
	if (definition) {
		const { themes, defaultTheme } = definition;
		if (!themes.includes(defaultTheme)) {
			say(
				"brand.json",
				`defaultTheme is "${defaultTheme}", which isn't one of its themes (${themes.join(", ")})`,
			);
		}
		for (const field of ["identifier", "server"] as const) {
			const other = sharing(root, id, field, definition[field]);
			if (other) say("brand.json", `${field} is "${definition[field]}", which is ${other}'s`);
		}
	}

	let theme: v.InferOutput<typeof themeFile> | undefined;
	if (definition?.themes.includes("brand")) theme = read("theme.json", themeFile) ?? undefined;
	else if (definition && existsSync(join(folder, "theme.json"))) {
		say("theme.json", 'isn\'t used: add "brand" to the themes in brand.json, or take it away');
	}

	function drawing(image: "icon.svg" | "mark.svg") {
		const path = join(folder, image);
		if (!existsSync(path)) return void say(image, "is missing");
		const svg = readFileSync(path, "utf8").trim();
		const problem = drawingProblem(svg, image === "icon.svg");
		if (problem) return void say(image, problem);
		return svg;
	}

	drawing("icon.svg");
	const svg = drawing("mark.svg");
	if (problems.length || !definition || !svg) throw wrong(problems);
	const mark = currentColor.test(svg)
		? { svg }
		: { src: `data:image/svg+xml,${encodeURIComponent(svg)}` };
	return { id, folder, mark, ...definition, ...(theme && { theme }) };
}

const currentColor = /\bcurrentColor\b/i;

/** Only a currentColor mark is inline, twice on the sign-in page. Keep it to simple shapes without ids. */
function plainDrawing(svg: string) {
	const shapes = "svg|g|path|circle|ellipse|line|polygon|polyline|rect";
	const attributes =
		"xmlns|viewBox|width|height|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|d|points|transform|opacity|fill|fill-rule|fill-opacity|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-opacity";
	const value = String.raw`(["'])[\w\s.,%#+():/-]*\1`;
	const tag = new RegExp(
		String.raw`<(?:${shapes})(?:\s+(?:${attributes})\s*=\s*${value})*\s*/?>|</(?:${shapes})>`,
		"g",
	);
	return /^<svg\s/.test(svg) && !/url\s*\(/i.test(svg) && !svg.replace(tag, "").trim();
}

function isSquare({ name, attributes }: SaxesTagPlain) {
	const { viewBox, width, height } = attributes;
	const box =
		viewBox
			?.trim()
			.split(/[\s,]+/)
			.map(Number) ?? [];
	return (
		name === "svg" &&
		box.length === 4 &&
		box.every(Number.isFinite) &&
		box[2] > 0 &&
		box[2] === box[3] &&
		width === height
	);
}

/** A favicon can also be opened as a document. Read XML so references in attributes are decoded. */
function drawingProblem(svg: string, icon: boolean) {
	const parser = new SaxesParser({ xmlns: false });
	let root: SaxesTagPlain | undefined;
	let problem: string | undefined;
	const local = (value: string) => /^(?:#|data:image\/)/i.test(value.trim());
	const external = "references must start with # or data:image/";
	let styles = "";
	parser.on("opentag", (tag) => {
		root ??= tag;
		if (!icon) return;
		if (/(^|:)(script|foreignObject)$/i.test(tag.name)) problem ??= `remove <${tag.name}>`;
		for (const [key, value] of Object.entries(tag.attributes)) {
			if (/(^|:)on\w+$/i.test(key)) problem ??= `remove the event handler ${key}`;
			if (/(^|:)href$|^xml:base$/i.test(key) && !local(value)) problem ??= external;
			styles += "\n" + value;
		}
	});
	parser.on("text", (text) => {
		styles += text;
	});
	parser.on("cdata", (text) => {
		styles += text;
	});
	parser.on("processinginstruction", ({ target }) => {
		if (icon && target === "xml-stylesheet") problem ??= external;
	});
	try {
		parser.write(svg).close();
	} catch (error) {
		return `expected a square drawing in valid SVG (${(error as Error).message})`;
	}
	if (!root || !isSquare(root))
		return 'expected a square drawing, with a viewBox like "0 0 1024 1024"';
	if (problem) return problem;
	if (icon) {
		// A CSS escape can spell part of url() or @import.
		const css = styles.replace(/\\([\da-f]{1,6})\s?|\\(.)/gi, (_, hex, char) =>
			hex ? String.fromCharCode(parseInt(hex, 16)) : char,
		);
		if (/@import\b/i.test(css)) return external;
		for (const [, target] of css.matchAll(/\burl\s*\(\s*["']?([^)"']*)/gi)) {
			if (!local(target)) return external;
		}
	} else if (currentColor.test(svg) && !plainDrawing(svg)) {
		return "expected only SVG shapes with plain colours in a currentColor mark, without ids, styles or links";
	}
}

/** The brand `BRAND` names, or Fieldworks. */
export const chosenBrand = (root: string) => readBrand(root, process.env.BRAND ?? DEFAULT_BRAND);

/** What the pages may know of it (`src/lib/brand.ts`). */
export const publicBrand = ({
	id,
	name,
	mark,
	mailFrom,
	themes,
	defaultTheme,
	theme,
}: BrandDefinition): Brand => ({ id, name, mark, mailFrom, themes, defaultTheme, theme });
