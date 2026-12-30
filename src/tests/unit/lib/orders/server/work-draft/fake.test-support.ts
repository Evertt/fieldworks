import type { WorkDraftProvider } from "#lib/orders/server/work-draft/extract.ts";

const examples = {
	nl: {
		done: "Bij deur 17 heb ik twee looprollen vervangen en de rails gesmeerd.",
		next: "De onderste afdichting is versleten, die moet volgende keer vervangen worden.",
		time: "Ik was er ongeveer een kwartier langer mee bezig dan gepland.",
		work: "Twee looprollen vervangen en rails gesmeerd.",
		finding: "De onderste afdichting is versleten",
		followUp: "Volgende keer de onderste afdichting vervangen.",
		part: "twee looprollen",
	},
	en: {
		done: "At door 17 I replaced two rollers and greased the rails.",
		next: "The lower seal is worn and needs replacing next time.",
		time: "It took about fifteen minutes longer than planned.",
		work: "Replaced two rollers and greased the rails.",
		finding: "The lower seal is worn",
		followUp: "Replace the lower seal next time.",
		part: "two rollers",
	},
};

const explanation = ({ done, next, time }: typeof examples.nl) => [done, next, time].join(" ");
export const dutchExplanation = explanation(examples.nl);
export const englishExplanation = explanation(examples.en);

/** Only the two synthetic visits in the plan. Labels can select references, never write prose. */
export const fakeWorkDraftProvider: WorkDraftProvider = async ({
	language,
	text,
	units,
	parts,
}) => {
	const example = examples[language];
	if (text !== explanation(example)) throw new Error("Unknown synthetic example");
	const doors = units.filter(({ label }) => /\bD-17\b/i.test(label));
	const unitId = doors.length === 1 ? doors[0].id : null;
	const rollers = parts.filter(({ label }) => /\b(looprol|roller)\b/i.test(label));
	return JSON.stringify({
		work: [{ text: example.work, evidence: example.done, unitId }],
		findings: [{ text: example.finding, evidence: example.finding, unitId }],
		followUp: [{ text: example.followUp, evidence: example.next, unitId }],
		times: [example.time],
		parts: rollers.length
			? [
					{
						evidence: example.part,
						candidateIds: rollers.map(({ id }) => id),
						action: "used",
						quantity: 2,
						unit: null,
					},
				]
			: [],
	});
};
