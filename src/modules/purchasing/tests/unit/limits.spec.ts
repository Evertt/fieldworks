import { readFileSync } from "node:fs";

import { expect, test } from "vite-plus/test";

test("drafts, reorder suggestions and receipts share the CLI-safe line limit", () => {
	for (const file of [
		"fields.ts",
		"purchase-fields.svelte",
		"reorder-card.svelte",
		"../../../scripts/my24/purchasing.ts",
	]) {
		const source = readFileSync(new URL("../../" + file, import.meta.url), "utf8");
		expect(source, file).toContain("MAX_LINES");
		expect(source, file).not.toMatch(/(?:slice\(0, |maxLength\()50/);
	}
	expect(readFileSync(new URL("../../receive-dialog.svelte", import.meta.url), "utf8")).toContain(
		"receiptBatches(",
	);
});
