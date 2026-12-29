import { defineConfig } from "@mizchi/mutator";

/**
 * Mutation testing (`pnpm test:mutation`): changes the code below in small ways and reports each
 * change no spec notices. See "Mutation testing" in docs/agents/tests.md.
 */
export default defineConfig({
	runner: "vitest",
	vitestConfig: "src/tests/mutation/vitest.config.ts",
	include: [
		"src/lib/components/data-table/ranges.ts",
		"src/lib/components/data-table/url-state.ts",
		"src/lib/dates.ts",
		"src/lib/orders/server/pricing.ts",
		"src/modules/contracts/server/billing.ts",
		"src/modules/invoices/credit-note.ts",
		"src/modules/invoices/invoice.ts",
	],
	reporters: ["text", "html", "json"],
});
