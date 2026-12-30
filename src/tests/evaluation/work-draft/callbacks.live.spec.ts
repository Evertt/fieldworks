import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { expect, test } from "vite-plus/test";

import { anthropicWorkDraft } from "#lib/orders/server/work-draft/anthropic.ts";
import { extractWorkDraft } from "#lib/orders/server/work-draft/extract.ts";

// Paid regression cases, separate from the locked service benchmark. Test the actual
// suggestions for meaning-bearing words, allowing different phrasing and order.
const cases = [
	{
		language: "nl",
		text: "Deur 18 lekt. Na de regen terugbellen en bij het bezoek twee bouten meenemen.",
		tasks: [
			[/bel/i, /klant/i, /regen/i, /18/],
			[/twee|2/i, /bouten/i, /mee/i, /18/, /^(?!.*regen)/i],
		],
	},
	{
		language: "en",
		text: "Door 18 leaks. Call back after the rain and bring two bolts on the visit.",
		tasks: [
			[/call|phone/i, /customer/i, /rain/i, /18/],
			[/two|2/i, /bolts/i, /bring|take/i, /18/, /^(?!.*rain)/i],
		],
	},
	{
		language: "nl",
		text: "Vrijdag de leverancier terugbellen over de motor.",
		tasks: [[/leverancier/i, /vrijdag/i, /bel/i, /motor/i]],
	},
	{
		language: "en",
		text: "Call the supplier back on Friday about the motor.",
		tasks: [[/supplier/i, /friday/i, /call|phone/i, /motor/i]],
	},
	{
		language: "nl",
		shared: true,
		text: "Alleen als de pomp weer lekt moet kantoor de klant bellen en een monteur sturen.",
		tasks: [
			[/kantoor/i, /bel/i, /klant/i, /als|indien/i, /lek/i],
			[/monteur/i, /als|indien/i, /lek/i],
		],
	},
	{
		language: "en",
		shared: true,
		text: "Only if the pump leaks again, the office should phone the customer and send an engineer.",
		tasks: [
			[/office/i, /call|phone/i, /customer/i, /if/i, /leak/i],
			[/engineer|technician/i, /if/i, /leak/i],
		],
	},
	{ language: "nl", text: "De klant belt ons morgen zelf terug.", tasks: [] },
	{ language: "en", text: "The customer will call us back tomorrow.", tasks: [] },
] as const;

function reversedCaller(task: string) {
	if (/\b(?:morgen|vrijdag) belt de (?:klant|leverancier)\b/i.test(task)) return true;
	return /\b(?:klant|leverancier) (?:belt|zal .*bellen|moet .*bellen)|\b(?:customer|supplier) (?:will |should |to )?(?:calls?|phones?)\b/i.test(
		task,
	);
}

test.each([
	["De leverancier morgen bellen.", "De leverancier belt morgen terug."],
	["Kantoor belt de klant morgen.", "Vrijdag belt de leverancier over de motor."],
	["Call the customer tomorrow.", "The customer will call tomorrow."],
])("reject a reversed callback in %s", (good, reversed) => {
	expect(reversedCaller(good)).toBe(false);
	expect(reversedCaller(reversed)).toBe(true);
});

test.skipIf(process.env.WORK_DRAFT_LIVE !== "callbacks" || process.env.CI)(
	"keep the recipient, caller and condition on the right task",
	async () => {
		const key =
			process.env.ANTHROPIC_API_KEY ?? parseEnv(readFileSync(".env", "utf8")).ANTHROPIC_API_KEY;
		if (!key) throw new Error("Missing Anthropic API key");
		const provider = anthropicWorkDraft(key, () => {});
		for (const [index, visit] of cases.entries()) {
			const { language, text, tasks } = visit;
			const result = await extractWorkDraft({ language, text, units: [], parts: [] }, provider);
			const label = "callback " + (index + 1);
			expect.soft(result.kind, label).toBe("draft");
			if (result.kind !== "draft") continue;
			const remaining = result.followUp.map((task) => task.text);
			expect.soft(remaining.some(reversedCaller), label).toBe(false);
			// A single conditional office instruction may cover both actions.
			if ("shared" in visit && remaining.length === 1) {
				expect
					.soft(
						tasks.flat().every((pattern) => pattern.test(remaining[0])),
						label,
					)
					.toBe(true);
				continue;
			}
			for (const checks of tasks) {
				const match = remaining.findIndex((task) => checks.every((pattern) => pattern.test(task)));
				expect.soft(match, label).toBeGreaterThanOrEqual(0);
				if (match >= 0) remaining.splice(match, 1);
			}
			expect.soft(remaining.length, label).toBe(0);
		}
	},
	120_000,
);
