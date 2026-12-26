import { describe, expect, it } from "vite-plus/test";

import { type Bars, scrolledTo } from "../../../mobile/bars.ts";

/** Whether the bars are small after each of `positions` in turn, on a page that scrolls `max`. */
function scroll(positions: number[], max = 1000) {
	let bars: Bars = { small: false, turn: positions[0] };
	return positions.map((y) => (bars = scrolledTo(bars, y, max)).small);
}

describe("the app's bars", () => {
	it("shrink once one scrolls down, and are back once one scrolls up", () => {
		expect(scroll([0, 60, 90, 300, 295, 280])).toEqual([false, true, true, true, true, false]);
	});

	it("don't mind a finger that trembles", () => {
		expect(scroll([200, 210, 205, 215])).toEqual([false, false, false, false]);
		expect(scroll([200, 230, 225, 230, 222])).toEqual([false, true, true, true, true]);
	});

	it("are there at the top of a page", () => {
		expect(scroll([200, 300, 40])).toEqual([false, true, false]);
	});

	it("stay small when the page bounces at its end", () => {
		expect(scroll([900, 1000, 1060, 1000])).toEqual([false, true, true, true]);
	});

	it("stay on a page that hardly scrolls", () => {
		expect(scroll([0, 60, 120], 120)).toEqual([false, false, false]);
	});
});
