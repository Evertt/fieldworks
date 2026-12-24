import { expect, test } from "vite-plus/test";

import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";

test("an open dialog keeps the record it opened with, and a closed one follows it", () => {
	let latest = { version: 1 };
	const shown = new ShownRecord(() => latest);
	latest = { version: 2 };
	expect(shown.record.version).toBe(2);

	shown.open = true;
	latest = { version: 3 };
	// Told again that it's open: still the record it opened with.
	shown.open = true;
	expect(shown.record.version).toBe(2);

	shown.open = false;
	expect(shown.record.version).toBe(3);
	shown.open = true;
	expect(shown.record.version).toBe(3);
});
