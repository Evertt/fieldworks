/**
 * The office's and the portals' pages are also the mobile app's, whose webview can't print and whose
 * own origin isn't the server's. So a page prints with `<PrintButton>`, which the app leaves out, and
 * writes a URL that's read elsewhere (a QR code, an integration's address) with `serverOrigin()`.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vite-plus/test";

const root = join(import.meta.dirname, "../../..");

/** Where `pattern` is in the pages and components, but in the files that are there for it. */
function uses(pattern: RegExp, allowed: string[]) {
	return globSync("src/**/*.{svelte,ts}", {
		cwd: root,
		exclude: ["src/tests/**", "src/modules/*/tests/**", "src/mobile/**", "src/**/server/**"],
	})
		.filter((file) => !allowed.includes(file))
		.filter((file) => pattern.test(readFileSync(join(root, file), "utf8")));
}

test("a page prints with <PrintButton>", () => {
	expect(
		uses(/\bwindow\.print\(/, [
			"src/lib/components/print-button.svelte",
			// Prints one of the page's sheets, from a <PrintButton>.
			"src/modules/quotations/sheet.svelte",
		]),
	).toEqual([]);
});

test("a URL for elsewhere starts with serverOrigin()", () => {
	expect(uses(/\bpage\.url\.origin\b/, ["src/lib/server-origin.ts"])).toEqual([]);
});
