import { describe, expect, it } from "vite-plus/test";

import {
	entryAt,
	opened,
	pageOf,
	type StackEntry,
	stepsBack,
	stepsBackTo,
} from "../../../mobile/stack.ts";

/** The stack after opening each of `paths` in turn, from entry 10 on; a tab's own page is a root. */
const walk = (...paths: string[]) =>
	paths.reduce<StackEntry[]>(
		(stack, path, i) =>
			opened(stack, {
				index: 10 + i,
				path,
				isRoot: ["/my", "/hours", "/portal", "/portal/scan", "/planner/more"].includes(path),
			}),
		[],
	);

describe("the app's stack of pages", () => {
	it("is a page deeper for each page opened from another, and starts anew at a tab", () => {
		expect(walk("/my", "/my/1", "/my/equipment/2", "/hours").map(({ depth }) => depth)).toEqual([
			0, 1, 2, 0,
		]);
	});

	it("has nothing under a page the app was opened with", () => {
		expect(walk("/my/1")[0].depth).toBe(0);
	});

	it.each([
		["/portal", "/portal/orders/1"],
		["/portal/scan", "/portal/equipment/2"],
		["/my", "/my/1"],
		["/planner/more", "/customers"],
	])("Back returns to %s from %s unless opened directly", (from, detail) => {
		const stack = walk(from, detail);
		expect(stepsBack(stack, 11)).toBe(1);
		expect(stepsBack(walk(detail), 10)).toBeUndefined();
	});

	it("a new tab starts its own stack even after following a notification", () => {
		const stack = walk("/portal", "/portal/orders/1", "/portal/scan", "/portal/equipment/2");
		expect(stepsBack(stack, 13)).toBe(1);
		expect(stepsBack(stack, 12)).toBeUndefined();
	});

	it("isn't deeper for the same page with another filter", () => {
		expect(walk("/my", "/my/1", "/my/1").at(-1)?.depth).toBe(1);
	});

	it("keeps the depth of a page that takes another's place", () => {
		const stack = opened(walk("/my", "/my/1"), {
			index: 11,
			path: "/my/2",
			isRoot: false,
			replaces: true,
		});
		expect(stack.at(-1)).toEqual({ index: 11, path: "/my/2", depth: 1 });
	});

	it("has what one chose in a dialog on a page opened from that page", () => {
		for (const [paths, depth] of [
			[["/my", "/my/1", "/my/1"], 2],
			[["/my", "/my"], 1],
		] as const) {
			const index = 10 + paths.length - 1;
			const stack = opened(walk(...paths), { index, path: "/my/2", isRoot: false, replaces: true });
			expect(stack.at(-1)).toEqual({ index, path: "/my/2", depth });
			expect(stepsBack(stack, index)).toBe(1);
		}
	});

	it("doesn't take the depth of a tab one went back from", () => {
		const stack = opened(walk("/my", "/hours"), { index: 11, path: "/my/1", isRoot: false });
		expect(stack.at(-1)).toEqual({ index: 11, path: "/my/1", depth: 1 });
	});

	it("forgets what was ahead once another page is opened", () => {
		const stack = opened(walk("/my", "/my/1", "/my/2"), {
			index: 11,
			path: "/my/3",
			isRoot: false,
		});
		expect(stack.map(({ path }) => path)).toEqual(["/my", "/my/3"]);
	});

	it("counts an open dialog's entry to the page under it", () => {
		const stack = walk("/my", "/my/1");
		expect(entryAt(stack, 12)?.path).toBe("/my/1");
		expect(stepsBackTo(stack, 12, "/my")).toBe(2);
	});

	it("counts a part of a record as a page, and a filter not", () => {
		expect(pageOf(new URL("tauri://localhost/my/1?part=time"))).toBe("/my/1?part=time");
		expect(pageOf(new URL("tauri://localhost/portal/orders?status=open"))).toBe("/portal/orders");
		expect(stepsBackTo(walk("/my", "/my/1", "/my/1?part=time"), 12, "/my/1")).toBe(1);
	});

	it("finds the way back only within the tab", () => {
		expect(stepsBackTo(walk("/my", "/my/1", "/my/equipment/2"), 12, "/my")).toBe(2);
		expect(stepsBackTo(walk("/my", "/hours", "/hours/1"), 12, "/my")).toBeUndefined();
	});
});
