/**
 * One way for each piece of a shell's chrome (the office's, the portals', the developers' and the
 * public pages'): `signOut` (`#lib/auth/session.remote.ts`) and `<SignOutButton>` to sign out,
 * `<OrganizationChoices>` to switch organization,
 * `<BrandMark>` for the square icon tile before a shell's name, `<AppearanceSwitchers>` for the
 * language, theme and mode, `useTenantOrderTypes()` for the tenant's order type names, and
 * `<PhoneShell>` for the phone shells of the customer, the engineer and the planner, and
 * `<SiteCard directions>` for the way to a site; and
 * `<NavSidebar>` and `getCurrentUser` (not checked here: a copy of those is no one line). Copies
 * drifted: three sign-out functions, five tiles, a portal without the theme. These refuse the
 * hand-written forms, by file and line.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "../../..");

/** The app's own files, without the tests (component tests render the switchers themselves). */
const appFiles = globSync(["src/**/*.{ts,svelte}"], {
	cwd: root,
	exclude: ["src/tests/**", "src/modules/*/tests/**", "src/lib/paraglide/**", "**/*.gen.ts"],
});

/** `file:line` of every line of `files` that matches `pattern`, but in the files of `except`. */
function offenders(
	files: { path: string; source: string }[],
	pattern: RegExp,
	except: readonly string[] = [],
) {
	return files
		.filter((file) => !except.includes(file.path))
		.flatMap((file) =>
			file.source
				.split("\n")
				.flatMap((line, index) => (pattern.test(line) ? [`${file.path}:${index + 1}`] : [])),
		);
}

const app = () =>
	appFiles.map((path) => ({ path, source: readFileSync(join(root, path), "utf8") }));

/** The square tile: a `size-8` box in the primary colours (the page's or the sidebar's). */
const brandTile =
	/class="(?=[^"]*\bsize-8\b)(?=[^"]*\brounded-lg\b)[^"]*\bbg-(?:sidebar-)?primary\b/;

/** An import of one of the three switchers. */
const switcher = /from "[^"]*\/(?:language|theme|mode)-switcher\.svelte"/;

describe("a shell's chrome", () => {
	it("has `footBar` on each bar over the tabs, so it joins them once they shrink", () => {
		const bars = app().filter(({ source }) => /sticky bottom-\(--tab-bar-height\)/.test(source));
		expect(bars.length).toBeGreaterThan(3);
		expect(bars.filter(({ source }) => !source.includes("{@attach footBar}"))).toEqual([]);
	});

	it("signs out with signOut from #lib/auth/session.remote.ts only", () => {
		expect(offenders(app(), /export const signOut\b/, ["src/lib/auth/session.remote.ts"])).toEqual(
			[],
		);
		expect(
			offenders(app(), /auth\.api\.signOut\(/, [
				"src/lib/auth/session.remote.ts",
				// Signs out to stay on the invitation, for the person it's for to accept it.
				"src/routes/invite/[key]/invite.remote.ts",
			]),
		).toEqual([]);
	});

	it("submits signOut with <SignOutButton> only", () => {
		expect(
			offenders(app(), /\bsignOut\.(?:action|method)\b/, ["src/lib/shells/sign-out-button.svelte"]),
		).toEqual([]);
	});

	it("submits switchOrganization with <OrganizationChoices> only", () => {
		expect(
			offenders(app(), /\bswitchOrganization\.for\(/, [
				"src/lib/shells/organization-choices.svelte",
			]),
		).toEqual([]);
	});

	it("shows the brand's tile with <BrandMark>", () => {
		expect(offenders(app(), brandTile, ["src/lib/shells/brand-mark.svelte"])).toEqual([]);
	});

	it("offers the language, theme and mode with <AppearanceSwitchers>", () => {
		expect(offenders(app(), switcher, ["src/lib/shells/appearance-switchers.svelte"])).toEqual([]);
	});

	it("puts a phone page in <PhoneShell>, which alone has the phone's frame", () => {
		expect(
			offenders(app(), /from "[^"]*\/phone-frame\.svelte"/, ["src/lib/shells/phone-shell.svelte"]),
		).toEqual([]);
	});

	it("gives the customer, the engineer and the planner each that one shell", () => {
		const layouts = ["customer", "engineer", "planner"].map(
			(role) => `src/routes/(mobile)/(${role})/+layout.svelte`,
		);
		const shells = offenders(
			app().filter(({ path }) => layouts.includes(path)),
			/import PhoneShell from "#lib\/shells\/phone-shell\.svelte"/,
		);
		expect(shells.map((line) => line.replace(/:\d+$/, "")).sort()).toEqual(layouts);
	});

	it("offers the way to a site with <SiteCard directions>", () => {
		const svelte = app().filter(({ path }) => path.endsWith(".svelte"));
		expect(
			offenders(svelte, /\bdirectionsTo\(/, ["src/lib/customers/ui/site-card.svelte"]),
		).toEqual([]);
	});

	it("names the order types with useTenantOrderTypes()", () => {
		expect(
			offenders(app(), /\bnameOrderTypes\(/, [
				"src/lib/orders/types.ts",
				"src/lib/shells/tenant-order-types.ts",
				"src/lib/orders/server/types.ts",
			]),
		).toEqual([]);
	});
});

describe("the checks", () => {
	const file = (path: string, source: string) => ({ path, source });

	it("find a hand-made tile, in either colours, and leave other boxes alone", () => {
		const found = offenders(
			[
				file(
					"a.svelte",
					[
						`<span class="flex size-8 items-center rounded-lg bg-primary text-primary-foreground">`,
						`<div class="flex aspect-square size-8 rounded-lg bg-sidebar-primary">`,
						`<Avatar.Root class="size-8 rounded-lg">`,
						`<span class="size-3 bg-primary"></span>`,
					].join("\n"),
				),
			],
			brandTile,
		);
		expect(found).toEqual(["a.svelte:1", "a.svelte:2"]);
	});

	it("find a switcher's import, and the files they're allowed in", () => {
		const files = [
			file("b.svelte", `\timport ModeSwitcher from "#lib/themes/mode-switcher.svelte";`),
			file("c.svelte", `\timport LanguageSwitcher from "#lib/i18n/language-switcher.svelte";`),
		];
		expect(offenders(files, switcher, ["c.svelte"])).toEqual(["b.svelte:1"]);
	});
});
