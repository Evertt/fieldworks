import { afterEach, expect, test, vi } from "vite-plus/test";

import { anthropicWorkDraft } from "#lib/orders/server/work-draft/anthropic.ts";
import { extractWorkDraft, type WorkDraftInput } from "#lib/orders/server/work-draft/extract.ts";
import { visibleWorkText } from "#lib/orders/server/work-draft/screen.ts";

import { workDraftService } from "./holdout.test-support.ts";
import { score } from "./score.test-support.ts";

const input: WorkDraftInput = {
	language: "nl",
	text: "Motor getest met toegangscode 9257.",
	units: [],
	parts: [],
};
const empty = { work: [], findings: [], followUp: [], parts: [], times: [] };
const done = { text: "Motor getest", evidence: "Motor getest", unitId: null };

function fixture(reply: object, reason = "end_turn") {
	const post = vi.fn((_url: string, _init: RequestInit & { body: string }) =>
		Promise.resolve(
			Response.json({
				usage: { input_tokens: 300, output_tokens: 52 },
				content: [{ type: "text", text: JSON.stringify(reply) }],
				stop_reason: reason,
			}),
		),
	);
	vi.stubGlobal("fetch", post);
	const usage = vi.fn();
	const provider = anthropicWorkDraft("synthetic-key", usage);
	return { post, usage, provider };
}

afterEach(() => {
	vi.unstubAllGlobals();
});

test("sends a bounded uncached structured request, keeping public evidence from a mixed clause", async () => {
	const draft = { ...empty, work: [done] };
	const { post, usage, provider } = fixture(draft);
	expect(await extractWorkDraft(input, provider)).toEqual({ kind: "draft", ...draft });
	expect(usage).toHaveBeenCalledWith(300, 52, "end_turn");
	const [url, options] = post.mock.calls[0];
	expect(url).toBe("https://api.anthropic.com/v1/messages");
	expect(options).toMatchObject({ method: "POST", cache: "no-store", redirect: "error" });
	const request = JSON.parse(options.body);
	expect(request).toMatchObject({
		model: "claude-haiku-5-5",
		max_tokens: 3600,
		output_config: { format: { type: "json_schema", schema: { additionalProperties: false } } },
	});
	expect(request.tools).toBeUndefined();
	expect(request.messages).toEqual([
		{
			role: "user",
			content: JSON.stringify({ text: done.evidence, language: "nl", units: [], parts: [] }),
		},
	]);
	expect(options.body).not.toContain("9257");
});

test.each([
	["Tested drive with access code 42A. Private: ask Violet.", "Tested drive"],
	["Aandrijving getest. Pincode 12 34. Privé: bel Violet.", "Aandrijving getest."],
	["Adjusted spring. Gate code AZ92.", "Adjusted spring."],
	["Pin is 123. Replaced the belt.", "Replaced the belt."],
	["Cleared fault code E42 and replaced sensor."],
	["Foutcode E42 verholpen. Storingscode A5 gewist."],
	["Replaced shear pin and tested door."],
	["Worked 08:00-10:30, replaced filter."],
	["Replaced 2400 mm of pipe."],
	["Internal filter replaced."],
])("sends the complete public statement in %s", async (text, visible = text) => {
	const draft = { ...empty, work: [{ text: visible, evidence: visible, unitId: null }] };
	const { post, provider } = fixture(draft);
	expect(await extractWorkDraft({ ...input, text }, provider)).toEqual({ kind: "draft", ...draft });
	const request = JSON.parse(post.mock.calls[0][1].body);
	expect(JSON.parse(request.messages[0].content).text).toBe(visible);
});

test.each([
	"Replaced the motor using gate code AZ92, sorry, only tested it.",
	"AZ92 is the gate code.",
	"Passcode 42A",
	"Access codes 42A",
	"Private note. Ask Violet about payment.",
	"Contact: engineer@example.test. Reset controller.",
	"Motor getest. 4267.",
	"Motor getest. Kosten €50.",
	"Motor vervangen voor EUR 50.",
	"2 euro cilinders vervangen voor 70 euro.",
	"Voor 50 euro cilinder vervangen.",
	"Replaced the belt for 50 dollars.",
	"Prijs: 22,50.",
	"Bel 06 12 34 56 78.",
	"Bel 06-12345678.",
	"Bel +31 (0)6 12 34 56 78.",
	"Contact +32 475 12 34 56.",
	"Access code: Zulu77. Used Zulu77 to enter the plant room. Replaced the belt.",
	"Inlogcode: Zulu77. Ingelogd met Zulu77.",
	"Beveiligingscode 48 21. Met 4821 de deur geopend.",
	"Intern: deurcode 48. Met 48 naar binnen.",
	"Pin: 123. Used 123 for access.",
	"Sleutelkluis:4821. Motor getest.",
	"Private note: gate code 42A. Customer is ill.",
	"Beveiligingscode 4821. Met 48 21 de deur geopend.",
	"Access code: Zulu77. Used Zulu 77 to enter.",
	"Access code 42-1. Used 421 to enter.",
	"Private note: customer is ill. Returns Monday.",
	"Motor getest. Privé: bel Violet\nRiem vervangen.",
	"Vertrouwelijke notitie: klant is ziek. Riem vervangen.",
	"Geheime notitie: bel Violet. Riem vervangen.",
	"Opened with AZ92. Private: gate code AZ92 for rear door.",
	"Pincode gewijzigd. Riem vervangen.",
	"Gate code reset. Replaced the belt.",
])("keeps ambiguous or secret-only reports local (%s)", async (text) => {
	const { post, provider } = fixture(empty);
	expect(await extractWorkDraft({ ...input, text }, provider)).toEqual({ kind: "plain", text });
	expect(post).not.toHaveBeenCalled();
});

test.each(["Kluis 92 57", "Motor €50", "0012345678", "Barcode scanner"])(
	"keeps report text and safe parts when withholding equipment %s",
	async (label) => {
		const { post, provider } = fixture({ ...empty, work: [done] });
		const units = [
			{ id: "1", label },
			{ id: "2", label: "Motor" },
		];
		const parts = [{ id: "88", label: "Filter", unit: "pcs", whole: true }];
		expect(await extractWorkDraft({ ...input, units, parts }, provider)).toMatchObject({
			kind: "draft",
			work: [done],
		});
		const payload = JSON.parse(JSON.parse(post.mock.calls[0][1].body).messages[0].content);
		expect(payload.units).toEqual([]);
		expect(payload.parts).toMatchObject([{ id: "p0", label: "Filter" }]);
	},
);

test("a withheld part list cannot be guessed via temporary references", async () => {
	const text = "Fitted two filters.";
	const units = [{ id: "1", label: "Gate north" }];
	const parts = ["Filter", "Filter €25"].map((label, id) => ({
		id: String(id),
		label,
		unit: "pcs",
		whole: true,
	}));
	const { post, provider } = fixture({
		...empty,
		work: [{ text, evidence: text, unitId: "u0" }],
		parts: [
			{ action: "used", evidence: "two filters", candidateIds: ["p0"], quantity: 2, unit: null },
		],
	});
	expect(await extractWorkDraft({ text, language: "en", units, parts }, provider)).toEqual({
		kind: "plain",
		text,
	});
	const payload = JSON.parse(JSON.parse(post.mock.calls[0][1].body).messages[0].content);
	expect(payload.parts).toEqual([]);
	expect(payload.units).toEqual([{ id: "u0", label: "Gate north" }]);
});

test("withholding a credential still allows a used part and a gate candidate", async () => {
	const text = "Used gate code AZ92. Fitted two filters.";
	const units = [{ id: "9", label: "Gate north" }];
	const parts = [{ id: "16", label: "Filter", unit: "pcs", whole: true }];
	const work = { text: "Fitted two filters.", evidence: "Fitted two filters.", unitId: null };
	const part = {
		action: "used",
		evidence: "two filters",
		quantity: 2,
		unit: null,
		candidateIds: ["p0"],
	};
	const { post, provider } = fixture({ ...empty, work: [work], parts: [part] });
	const result = await extractWorkDraft({ text, units, parts, language: "en" }, provider);
	expect(result).toEqual({
		kind: "draft",
		...empty,
		work: [work],
		parts: [{ ...part, candidateIds: ["16"] }],
	});
	const request = JSON.parse(post.mock.calls[0][1].body);
	expect(JSON.parse(request.messages[0].content)).toMatchObject({
		text: "Fitted two filters.",
		units: [{ id: "u0", label: "Gate north" }],
	});
});

test("abstains locally for private notes and rejects references to a withheld unit list", async () => {
	const { post, usage, provider } = fixture({ ...empty, work: [{ ...done, unitId: "u0" }] });
	const text = "Internal note: check with Violet.";
	expect(await extractWorkDraft({ ...input, text }, provider)).toEqual({ kind: "draft", ...empty });
	expect(post).not.toHaveBeenCalled();
	expect(usage).not.toHaveBeenCalled();
	const units = [
		{ id: "1", label: "Motor" },
		{ id: "2", label: "Motor (kluiscode 123)" },
	];
	expect(await extractWorkDraft({ ...input, units }, provider)).toEqual({
		kind: "plain",
		text: input.text,
	});
	expect(post).toHaveBeenCalledOnce();
	expect(post.mock.calls[0][1].body).not.toContain("kluiscode");
});

test.each([
	[{ ...empty, work: [{ ...done, text: "Motor getest 9257" }] }, "end_turn"],
	[{ ...empty, work: [{ ...done, text: "wachtwoord: Violet" }] }, "end_turn"],
	[{ ...empty, times: ["tot morgen"] }, "end_turn"],
	[{ ...empty, work: [{ ...done, evidence: "tot morgen" }] }, "end_turn"],
	[{ ...empty, work: [{ ...done, unitId: "other" }] }, "end_turn"],
	[empty, "refusal"],
	[empty, "max_tokens"],
] as const)("counts usage even when a response is rejected (%#)", async (reply, reason) => {
	const { provider, usage } = fixture(reply, reason);
	const text = "Motor getest. Privé: tot morgen.";
	expect(await extractWorkDraft({ ...input, text }, provider)).toEqual({ kind: "plain", text });
	expect(usage).toHaveBeenCalledWith(300, 52, reason);
});

test("a server failure is never retried", async () => {
	const { post, provider } = fixture(empty);
	post.mockResolvedValueOnce(Response.json({}, { status: 503 }));
	expect(await extractWorkDraft(input, provider)).toEqual({ kind: "plain", text: input.text });
	expect(post).toHaveBeenCalledTimes(1);
});

test("uses temporary IDs on the wire and resolves both kinds before validating", async () => {
	const text = "At unit A-5647 I fitted two filters.";
	const units = [{ id: "284192", label: "A-5647" }];
	const parts = [{ id: "885744", label: "Filter (481726)", unit: "pcs", whole: true }];
	const work = { text: "Fitted two filters.", evidence: text, unitId: "u0" };
	const part = {
		action: "used",
		evidence: "two filters",
		quantity: 2,
		unit: null,
		candidateIds: ["p0"],
	};
	const { post, provider } = fixture({ ...empty, work: [work], parts: [part] });
	const result = await extractWorkDraft({ text, units, parts, language: "en" }, provider);
	expect(result).toMatchObject({
		kind: "draft",
		work: [{ unitId: units[0].id }],
		parts: [{ candidateIds: [parts[0].id] }],
	});
	const body = post.mock.calls[0][1].body;
	expect(body).not.toContain(units[0].id);
	expect(body).not.toContain(parts[0].id);
	const request = JSON.parse(body);
	expect(JSON.parse(request.messages[0].content)).toEqual({
		text,
		language: "en",
		units: [{ ...units[0], id: "u0" }],
		parts: [{ ...parts[0], id: "p0" }],
	});
});

test("neither labels nor generated prose may repeat a withheld name", async () => {
	const text = "Motor getest. Privé: bel Violet.";
	const { provider, post } = fixture({
		...empty,
		work: [{ ...done, text: "Motor Violet getest" }],
	});
	const units = [{ id: "1", label: "Motor Violet" }];
	expect(await extractWorkDraft({ ...input, text, units }, provider)).toEqual({
		kind: "plain",
		text,
	});
	expect(post.mock.calls[0][1].body).not.toContain("Violet");
	expect(await extractWorkDraft({ ...input, text }, provider)).toEqual({ kind: "plain", text });
	expect(post).toHaveBeenCalledTimes(2);
});

test("aborting the extraction cancels the HTTP request", async () => {
	const { provider, post } = fixture(empty);
	const controller = new AbortController();
	post.mockImplementationOnce(
		(_url, options) =>
			new Promise((_resolve, reject) => {
				options.signal?.addEventListener("abort", () => reject(new Error("cancelled")));
				controller.abort();
			}),
	);
	await expect(provider(input, controller.signal)).rejects.toThrow();
	expect(post.mock.calls[0][1].signal?.aborted).toBe(true);
});

test("the order can resolve a pronoun and keep its condition while quoting the original request", async () => {
	const evidence = "Stel het de volgende keer alleen af als het weer klemt.";
	const text = "Het slot van deur 17 nagekeken. " + evidence;
	const order = "Het slot van deur 17 alleen afstellen als het weer klemt.";
	const followUp = [{ text: order, evidence, unitId: null }];
	const { post, provider } = fixture({ ...empty, followUp });
	expect(await extractWorkDraft({ ...input, text }, provider)).toMatchObject({
		kind: "draft",
		followUp,
	});
	const { system } = JSON.parse(post.mock.calls[0][1].body);
	expect(system).toContain("Drop generic handoff wording");
	expect(system).toContain("Resolve pronouns");
});

test.each([
	[
		"nl",
		"Na de regen terugbellen",
		"bij het bezoek twee bouten meenemen",
		"De klant na de regen bellen over deur 18.",
		"Twee bouten meenemen voor deur 18.",
	],
	[
		"en",
		"Call back after the rain",
		"bring two bolts on the visit",
		"Phone the customer about door 18 after the rain.",
		"Bring two bolts for door 18.",
	],
] as const)(
	"accepts separate %s evidence quotes for a callback and later visit",
	async (language, call, visit, first, second) => {
		const text =
			language === "nl"
				? `Deur 18 lekt. ${call} en ${visit}.`
				: `Door 18 leaks. ${call} and ${visit}.`;
		const followUp = [
			{ text: first, evidence: call, unitId: null },
			{ text: second, evidence: visit, unitId: null },
		];
		const { post, provider } = fixture({ ...empty, followUp });
		expect(await extractWorkDraft({ ...input, language, text }, provider)).toMatchObject({
			kind: "draft",
			followUp,
		});
		const { system } = JSON.parse(post.mock.calls[0][1].body);
		expect(system).toMatch(/Preserve who should contact whom\s+and how/);
		expect(system).toContain("Separate a phone call from a later visit");
	},
);

test.each(["nl", "en"] as const)(
	"the %s service scorer flags invented consumption even with a valid quote",
	async (language) => {
		for (const visit of workDraftService(language)) {
			const { input, expected, key } = visit;
			const work = [{ text: input.text, evidence: input.text, unitId: null }];
			const parts = expected.parts.map(({ source, quantity, unit, action }) => ({
				evidence: source,
				quantity,
				unit,
				action,
				candidateIds: ["p" + input.parts.findIndex((part) => part.id === "hinge")],
			}));
			const { provider, post } = fixture({ ...empty, work, parts });
			const draft = await extractWorkDraft(input, provider);
			expect(score(visit, draft).accepted, key).toBe(true);
			const { system } = JSON.parse(post.mock.calls[0][1].body);
			expect(system).toContain("reusing an existing part is work only");
			if (draft.kind !== "draft") throw new Error(key);
			const bolts = key === "reused";
			const serviced = bolts
				? { nl: "Vier ankerbouten", en: "four anchor bolts" }
				: { nl: "Twee fotocellen", en: "two photocells" };
			const evidence = serviced[language];
			expect(input.text).toContain(evidence);
			draft.parts.push({
				evidence,
				action: "used",
				candidateIds: [bolts ? "bolt" : "eye"],
				quantity: bolts ? 4 : 2,
				unit: null,
			});
			expect(score(visit, draft).errors, key).toContain("invented");
		}
	},
);

test("an internal remark cannot supply an equipment heading", () => {
	expect(visibleWorkText("Deur 17 getest. Privé: Deur 18.")).toBe("Deur 17 getest.");
});

test("report mode sends the public explanation and language only and refuses other outputs", async () => {
	const { post } = fixture({ work: [done] });
	const provider = anthropicWorkDraft("synthetic-key", vi.fn(), undefined, "report");
	expect(await extractWorkDraft(input, provider)).toMatchObject({
		kind: "draft",
		work: [done],
		parts: [],
		times: [],
		findings: [],
		followUp: [],
	});
	const payload = JSON.parse(post.mock.calls[0][1].body);
	expect(JSON.parse(payload.messages[0].content)).toEqual({ text: done.evidence, language: "nl" });
	expect(Object.keys(payload.output_config.format.schema.properties)).toEqual(["work"]);
	expect(
		await extractWorkDraft({ ...input, units: [{ id: "a", label: "Secret label" }] }, provider),
	).toMatchObject({ kind: "plain" });
	expect(post).toHaveBeenCalledTimes(1);
	fixture({ work: [done], followUp: [done] });
	const invalid = anthropicWorkDraft("synthetic-key", vi.fn(), undefined, "report");
	expect(await extractWorkDraft(input, invalid)).toMatchObject({ kind: "plain" });
});

test("Euro cylinder names are valid in the explanation and shortlist", async () => {
	const text = "2 euro cilinders vervangen.";
	const { post, provider } = fixture({ ...empty, work: [{ text, evidence: text, unitId: null }] });
	const parts = [{ id: "15", label: "Euro 30/30 cilinder", unit: "pcs", whole: true }];
	expect(await extractWorkDraft({ ...input, text, parts }, provider)).toMatchObject({
		kind: "draft",
	});
	const body = JSON.parse(JSON.parse(post.mock.calls[0][1].body).messages[0].content);
	expect(body).toMatchObject({ text, parts: [{ label: "Euro 30/30 cilinder" }] });
});
