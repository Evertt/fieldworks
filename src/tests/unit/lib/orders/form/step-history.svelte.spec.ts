import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { stepHistory } from "#lib/orders/form/step-history.svelte.ts";

import { page } from "../../components/data-table/fake-navigation.svelte.ts";

const goto = vi.hoisted(() => vi.fn<(url: string, options: object) => Promise<void>>());
vi.mock("$app/navigation", () => ({ goto }));
vi.mock("$app/state", () => import("../../components/data-table/fake-navigation.svelte.ts"));

const form = $state({ reachable: 4, busy: false });
let steps: ReturnType<typeof stepHistory>;
let stop: () => void;
const go = vi.spyOn(history, "go").mockImplementation(() => {});

beforeEach(() => {
	goto.mockReset().mockResolvedValue();
	go.mockClear();
	page.state = {};
	Object.assign(form, { reachable: 4, busy: false });
	stop = $effect.root(() => {
		steps = stepHistory({ reachable: () => form.reachable, busy: () => form.busy });
	});
});
afterEach(() => stop());

/** The browser shows another entry of this page. */
function arrive(trail?: number[]) {
	page.state = trail ? { steps: trail } : {};
	flushSync();
}

test("going on adds an entry, and Back shows the step before", () => {
	steps.show(2);
	expect(goto).toHaveBeenCalledWith("", {
		shallow: true,
		replace: false,
		state: { steps: [1, 2] },
	});
	expect(steps.current).toBe(2);
	arrive([1, 2]);
	steps.show(1);
	// The form's own Back is the browser's, rather than another entry.
	expect(go).toHaveBeenCalledWith(-1);
	expect(goto).toHaveBeenCalledTimes(1);
	arrive();
	expect(steps.current).toBe(1);
});

test("an entry of a step that can't be reached any more shows the furthest that can", () => {
	arrive([1, 2, 3]);
	expect(steps.current).toBe(3);
	form.reachable = 1;
	expect(steps.current).toBe(1);
});

test("the step stays while the order is sent, but a refusal shows the step to correct", () => {
	arrive([1, 2, 3, 4]);
	form.busy = true;
	steps.show(3);
	expect(go).not.toHaveBeenCalled();
	expect(goto).not.toHaveBeenCalled();
	steps.correct(2);
	expect(goto).toHaveBeenCalledWith("", {
		shallow: true,
		replace: true,
		state: { steps: [1, 2] },
	});
	expect(steps.current).toBe(2);
});
