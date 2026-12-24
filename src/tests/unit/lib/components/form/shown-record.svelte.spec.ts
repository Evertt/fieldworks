import { expect, test } from "vite-plus/test";

import { lineItems } from "#lib/components/form/line-items.svelte.ts";
import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";

test("an open dialog keeps the record it opened with, and a closed one follows it", () => {
	let latest = { version: 1 };
	const shown = new ShownRecord(() => latest);
	latest = { version: 2 };
	expect(shown.record.version).toBe(2);

	shown.open = true;
	const first = shown.key;
	latest = { version: 3 };
	// Told again that it's open: still the record it opened with.
	shown.open = true;
	expect(shown.record.version).toBe(2);
	expect(shown.version).toBe("2");
	expect(shown.key).toBe(first);

	shown.open = false;
	expect(shown.record.version).toBe(3);
	shown.open = true;
	expect(shown.key).not.toBe(first);
	expect(shown.version).toBe("3");
	expect(shown.record.version).toBe(3);
});

test("a refresh leaves typed rows alone until Cancel, even when the supplier stays the same", () => {
	let latest = [{ quantity: 2, price: 11 }];
	const shown = new ShownRecord(() => {
		const from = latest;
		return { lines: lineItems(() => from.map((line) => ({ ...line }))) };
	});
	shown.open = true;
	const { lines } = shown.record;
	lines.rows[0].price = 17;
	lines.add({ quantity: 1, price: 25 });
	latest = [{ quantity: 4, price: 11 }];
	expect(shown.record.lines.rows).toMatchObject([
		{ quantity: 2, price: 17 },
		{ quantity: 1, price: 25 },
	]);
	shown.open = false;
	shown.open = true;
	expect(shown.record.lines.rows).toMatchObject([{ quantity: 4, price: 11 }]);
});
