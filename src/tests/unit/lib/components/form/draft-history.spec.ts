import fc from "fast-check";
import { expect, test } from "vite-plus/test";

import { draftHistory } from "#lib/components/form/draft-history.ts";

const typed = { filled: null, input: null, parts: { part: "2" } };

test("only the exact draft accepted by the server stays gone on return or reload", () => {
	const edit = fc.record({
		description: fc.constantFrom<string>("Repair", "Inspect"),
		quantity: fc.integer({ min: 1, max: 4 }),
	});
	const original = { description: "Repair", quantity: 2 };
	const content = ({ description, quantity }: typeof original) => ({
		filled: null,
		input: { description },
		parts: { part: String(quantity) },
	});
	fc.assert(
		fc.property(fc.boolean(), fc.array(edit, { maxLength: 8 }), (accepted, edits) => {
			let ids: string[] = [];
			const history = draftHistory([], (sent) => (ids = sent));
			const reload = () => draftHistory(ids, () => {}).open();
			const form = history.open();
			const answer = form.submit(content(original));
			const kept = form.capture(content(original));
			// Only the same page can still get the answer to an in-flight create.
			expect(reload().restore(kept)).toBeUndefined();
			const again = history.open();
			const restored = again.restore(kept)!;
			expect(restored).toEqual(content(original));
			let latest = again.capture(restored);
			for (const edit of edits) latest = again.capture(content(edit));
			answer(accepted);
			const last = edits.at(-1) ?? original;
			const same = last.description === original.description && last.quantity === original.quantity;
			const expected = accepted && same ? undefined : content(last);
			expect(history.open().restore(latest)).toEqual(expected);
			expect(reload().restore(latest)).toEqual(expected);
		}),
		{
			examples: [
				[true, []],
				[false, []],
				[true, [{ ...original, quantity: 3 }]],
				[true, [{ ...original, description: "Inspect" }, original]],
			],
		},
	);
});

test("an older version belongs with its draft, only on the same record", () => {
	const form = draftHistory([], () => {}).open();
	const content = { ...typed, filled: { id: 7, version: 41 } };
	const draft = form.capture(content);
	expect(form.restore(draft, 7)).toEqual(content);
	expect(form.restore(draft, 8)).toBeUndefined();
	expect(form.restore(draft, 7, () => false)).toBeUndefined();
	for (const legacy of [null, { description: "Typed" }, form.capture(typed)]) {
		expect(form.restore(legacy, 7)).toBeUndefined();
	}
});
