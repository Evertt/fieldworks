import { readFileSync } from "node:fs";

import { expect, test } from "vite-plus/test";

import { brand } from "#lib/brand.ts";
import { DEFAULT_THEME, themes } from "#lib/themes/index.ts";

import { mobileShell } from "../../../mobile/hooks.server.ts";

test("the mobile splash has the mark and both modes of the default theme before hydration", () => {
	const html = mobileShell(readFileSync(new URL("../../../app.html", import.meta.url), "utf8"));
	expect(html).toContain("svg" in brand.mark ? brand.mark.svg : brand.mark.src);
	expect(html).toContain(`data-theme="${DEFAULT_THEME}"`);
	const head = html.split("</head>")[0];
	const theme = themes[DEFAULT_THEME];
	expect(head).toContain(`--primary: ${theme.vars?.["--primary"]};`);
	expect(head).toContain(`:root.dark[data-theme="${DEFAULT_THEME}"]`);
	expect(head).toContain(`--primary: ${theme.darkVars?.["--primary"]};`);
});
