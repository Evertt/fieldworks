import { expect, test } from "vite-plus/test";

import { workReport } from "#lib/orders/server/work-draft/report.ts";

const doors = [
	{ id: "a", label: "SN-1 · Door 17" },
	{ id: "b", label: "SN-2 · Door 18" },
];

test("keep repeated visits and common work in order, naming each group only once", () => {
	const report = workReport(
		[
			{ unitId: "a", text: " Cleaned both photocells. " },
			{ unitId: "a", text: "Tested ten times." },
			{ unitId: "b", text: "Fitted two new photocells." },
			{ unitId: null, text: "Cleaned the hinges on both doors." },
			{ unitId: "b", text: "Tested the motor." },
			{ unitId: "a", text: "Adjusted the guide." },
		],
		doors,
		"Door 17 kept reopening. Door 18 showed a warning.",
	);
	expect(report).toBe(
		"Door 17: Cleaned both photocells. Tested ten times.\nDoor 18: Fitted two new photocells.\nCleaned the hinges on both doors.\nDoor 18: Tested the motor.\nDoor 17: Adjusted the guide.",
	);
});

test("retain a location already in the sentence and use only a stated serial for a shared title", () => {
	expect(
		workReport(
			[
				{ unitId: "a", text: "Bij deur 17 de rails gesmeerd." },
				{ unitId: "b", text: "Twee bouten vervangen." },
				{ unitId: "c", text: "Motor getest." },
			],
			[
				{ id: "a", label: "Deur 17" },
				{ id: "b", label: "D-2 · Hek" },
				{ id: "c", label: "D-3 · Hek" },
			],
			"Deur 17, hek D-2, hek D-3.",
		),
	).toBe("Bij deur 17 de rails gesmeerd.\nD-2: Twee bouten vervangen.\nD-3: Motor getest.");
});

test("a single matched unit needs no extra heading even with other candidates", () => {
	expect(
		workReport(
			[
				{ unitId: "a", text: "Cleaned the guide." },
				{ unitId: "a", text: "Tested." },
			],
			doors,
			"Door 17. Cleaned the guide. Tested.",
		),
	).toBe("Cleaned the guide. Tested.");
});

test.each(["Door 17 and 18", "Door 17, Door 180"])(
	"avoid misleading partial headings for %s",
	(source) => {
		expect(
			workReport(
				[
					{ unitId: "a", text: "Cleaned the photocells." },
					{ unitId: "b", text: "Fitted new photocells." },
				],
				doors,
				source,
			),
		).toBe("Cleaned the photocells.\nFitted new photocells.");
	},
);
