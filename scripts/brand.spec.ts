import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, test } from "vite-plus/test";

import { brand, hasWiki } from "#lib/brand.ts";
import { builtInThemes } from "#lib/themes/built-in.ts";

import { brandAssets, renderIcons } from "./brand-icons.ts";
import { chosenBrand, publicBrand, readBrand } from "./brand.ts";

const repository = join(import.meta.dirname, "..");
let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "brands-"));
	for (const id of ["fieldworks", "acme"]) {
		cpSync(join(repository, "brands", id), join(root, "brands", id), { recursive: true });
	}
});
afterEach(() => rmSync(root, { recursive: true }));

const file = (name: string) => join(root, "brands/acme", name);

/** Acme with some of its `brand.json` changed; `undefined` takes a field away. */
const change = (fields: Record<string, unknown>, name = "brand.json") =>
	writeFileSync(
		file(name),
		JSON.stringify({ ...JSON.parse(readFileSync(file(name), "utf8")), ...fields }),
	);

const acme = () => readBrand(root, "acme");

test("Fieldworks offers every theme of the app, and is what's built unless told otherwise", () => {
	const fieldworks = readBrand(repository, "fieldworks");
	expect(fieldworks).toMatchObject({
		name: "Fieldworks",
		identifier: "nl.devign.fieldworks",
		defaultTheme: "lagoon",
	});
	expect(fieldworks.themes).toEqual(Object.keys(builtInThemes));
	expect(brand).toEqual(publicBrand(chosenBrand(repository)));
});

test("only Fieldworks shows the wiki", () => {
	expect(hasWiki).toBe(brand.id === "fieldworks");
});

test("the example brand has colours of its own, and the pages don't learn its server", () => {
	expect(acme()).toMatchObject({ id: "acme", theme: { label: "Acme" } });
	expect(publicBrand(acme())).not.toHaveProperty("server");
	expect(publicBrand(acme())).not.toHaveProperty("folder");
});

test("names the brands there are when asked for another", () => {
	expect(() => readBrand(root, "acne")).toThrow(
		'no brand "acne" in brands/, only acme, fieldworks',
	);
});

test.each([
	["name", "", "name is"],
	["name", "A name that is much too long for it", "at most 30 characters"],
	["name", "Acme/Service", "expected letters and digits"],
	["identifier", "acme", "three or more parts"],
	["identifier", "nl.acme-service.app", "three or more parts"],
	["identifier", "nl.new.service", "a word of Java's or Kotlin's"],
	["identifier", "nl.devign.fieldworks", "which is fieldworks's"],
	["server", "http://service.acme.example", "expected an https origin"],
	["server", "https://service.acme.example/", "expected an https origin"],
	["server", "https://fieldworks.devign.workers.dev", "which is fieldworks's"],
	["identifier", "com.tauri.dev", "Tauri's own example"],
	["name", "   ", "expected some text"],
	["name", `${"A".repeat(29)}!`, "expected letters and digits"],
	["mailFrom", "Acme", "expected an email address"],
	["themeColor", "red", "expected a colour like"],
	["themeColor", "#12345678", "expected a colour like"],
	["themes", [], "at least one theme"],
	["themes", ["brand", "neutral", "brand"], "each theme once"],
	["themes", ["brand", "lagune"], 'themes.1 is "lagune", expected one of neutral'],
	["defaultTheme", "lagoon", "isn't one of its themes (brand, neutral)"],
])("refuses %s %j", (field, value, message) => {
	change({ [field]: value });
	expect(acme).toThrow(message);
	expect(acme).toThrow("brands/acme/brand.json: ");
});

test("says every field that's missing or unknown at once", () => {
	change({ name: undefined, server: undefined, colour: "red" });
	expect(acme).toThrow("name is missing");
	expect(acme).toThrow("server is missing");
	expect(acme).toThrow("colour isn't a field it has");
});

test.each(["red; } body { display: none", "#12345", "oklch(---)", "rgb(1)", "oklch(0.5 0.2)"])(
	"refuses the colour %j, as it goes into the page's styles",
	(value) => {
		change({ vars: { "--primary": value } }, "theme.json");
		expect(acme).toThrow("expected a plain colour");
	},
);

test("takes colours only in theme.json, one at least", () => {
	change({ vars: { "--radius": "1rem" } }, "theme.json");
	expect(acme).toThrow("--radius");
	change({ vars: {} }, "theme.json");
	expect(acme).toThrow("at least one colour");
});

test("wants a dark colour for every light one", () => {
	change({ darkVars: { "--primary": "#fff" } }, "theme.json");
	expect(acme).toThrow("expected darkVars to have every colour that vars has");
});

test("wants theme.json exactly when the brand offers its own theme", () => {
	change({ themes: ["neutral"], defaultTheme: "neutral" });
	expect(acme).toThrow("theme.json: isn't used");
	rmSync(file("theme.json"));
	expect(acme().theme).toBeUndefined();
	change({ themes: ["brand"], defaultTheme: "brand" });
	expect(acme).toThrow("theme.json: is missing");
});

test("wants both images, square", () => {
	rmSync(file("icon.svg"));
	writeFileSync(file("mark.svg"), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"/>');
	expect(acme).toThrow("brands/acme/icon.svg: is missing");
	expect(acme).toThrow("brands/acme/mark.svg: expected a square drawing");
});

test.each([
	["<svg viewBox='0 0 64 64'></svg>", true],
	['<svg viewBox="0 0 64 64">', false],
	['<svg width="128" height="64" viewBox="0 0 64 64"></svg>', false],
	['<svg viewBox="64 64"></svg>', false],
])("the drawing %s is square: %s", (svg, square) => {
	writeFileSync(file("mark.svg"), svg);
	if (square) expect(acme().id).toBe("acme");
	else expect(acme).toThrow("expected a square drawing");
});

test.each([
	"<script>alert(1)</script>",
	'<path onload="alert(1)"/>',
	'<use href="https://example.com/image"/>',
	'<path fill="url(https://example.com/image)"/>',
	'<path fill="u&#114;l(#a)"/>',
	'<path id="splash"/>',
	'<path style="fill:red"/>',
	"<foreignObject/>",
])("refuses %s in either drawing", (content) => {
	for (const image of ["mark.svg", "icon.svg"]) {
		writeFileSync(file(image), `<svg viewBox="0 0 64 64">${content}</svg>`);
		expect(acme).toThrow(`${image}: expected only SVG shapes`);
	}
});

test("only a currentColor mark gets the theme's tile", () => {
	expect(publicBrand(readBrand(root, "fieldworks")).mark.tiled).toBe(true);
	expect(publicBrand(acme()).mark).toEqual({
		svg: readFileSync(file("mark.svg"), "utf8").trim(),
		tiled: false,
	});
});

test("the web assets follow the drawing, even when it changes in the same folder", () => {
	cpSync(join(repository, "static"), join(root, "static"), { recursive: true });
	const generate = () => join(root, brandAssets(root, acme()));
	const assets = generate();
	const read = (name: string) => readFileSync(join(assets, name));
	expect(read("robots.txt")).toEqual(readFileSync(join(repository, "static/robots.txt")));
	expect(read("favicon.svg")).toEqual(readFileSync(file("icon.svg")));
	expect(JSON.parse(read("manifest.webmanifest").toString())).toMatchObject({
		name: "Acme Service",
		short_name: "Acme Service",
		theme_color: "#b3261e",
		background_color: "#ffffff",
		icons: [
			{ src: "/icon-192.png", purpose: "any" },
			{ src: "/icon-512.png", purpose: "any" },
			{ src: "/icon-512.png", purpose: "maskable" },
		],
	});
	for (const size of [180, 192, 512]) {
		const png = read(size === 180 ? "apple-touch-icon.png" : `icon-${size}.png`);
		// The first two words of the PNG's IHDR are width and height.
		expect(png.toString("ascii", 1, 4)).toBe("PNG");
		expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
	}
	const other = join(root, "brands/fieldworks/icon.svg");
	renderIcons(other, join(root, "expected"), [192]);
	const expected = readFileSync(join(root, "expected/192x192.png"));
	expect(read("icon-192.png").equals(expected)).toBe(false);
	cpSync(other, file("icon.svg"));
	generate();
	expect(read("icon-192.png")).toEqual(expected);
});

test("a broken folder of another brand doesn't stop this one", () => {
	writeFileSync(join(root, "brands/fieldworks/brand.json"), "{");
	expect(acme().id).toBe("acme");
});

test("says so when brand.json isn't JSON", () => {
	writeFileSync(file("brand.json"), "{");
	expect(acme).toThrow("brands/acme/brand.json: isn't JSON");
});
