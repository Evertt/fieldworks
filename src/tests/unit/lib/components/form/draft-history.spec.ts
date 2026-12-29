import { expect, test } from "vite-plus/test";

import { draftHistory } from "#lib/components/form/draft-history.ts";

const typed = { filled: null, input: null, parts: { part: "2" } };

test.each([true, false])(
	"a draft left during a save comes back only after refusal (accepted %s)",
	(accepted) => {
		let ids: string[] = [];
		const history = draftHistory([], (sent) => (ids = sent));
		const form = history.open();
		const answer = form.submit(typed);
		const kept = form.capture(typed);
		expect(kept.sent).toBeTruthy();
		expect(history.open().restore(kept)).toEqual(typed);
		// A fresh page cannot know whether the server created the record.
		expect(
			draftHistory(ids, () => {})
				.open()
				.restore(kept),
		).toBeUndefined();
		answer(accepted);
		const expected = accepted ? undefined : typed;
		expect(history.open().restore(kept)).toEqual(expected);
		expect(
			draftHistory(ids, () => {})
				.open()
				.restore(kept),
		).toEqual(expected);
	},
);

test("reopening during a save keeps the submission until its answer, without losing later edits", () => {
	const history = draftHistory([], () => {});
	const form = history.open();
	const answer = form.submit(typed);
	const again = history.open();
	const restored = again.restore(form.capture(typed))!;
	const same = again.capture(restored);
	const changed = { ...typed, parts: { part: "3" } };
	const newer = again.capture(changed);
	answer(true);
	expect(history.open().restore(same)).toBeUndefined();
	expect(history.open().restore(newer)).toEqual(changed);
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
