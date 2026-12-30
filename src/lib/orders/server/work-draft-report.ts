import type { WorkDraftInput } from "./work-draft.ts";

// A match may come from an earlier observation, outside the work sentence itself.
// Prefer the title to the serial. Never add a name the engineer didn't mention.
function distinctNames(units: WorkDraftInput["units"]) {
	const names = units.flatMap(({ id, label }) =>
		label
			.split(" · ")
			.reverse()
			.map((name) => ({ id, name: name.trim() })),
	);
	return names
		.filter(
			({ id, name }) =>
				name &&
				!names.some((other) => other.id !== id && other.name.toLowerCase() === name.toLowerCase()),
		)
		.map(({ id, name }) => ({
			id,
			name,
			pattern: new RegExp(`(?<![\\p{L}\\p{N}-])${RegExp.escape(name)}(?![\\p{L}\\p{N}-])`, "iu"),
		}));
}

/** Separate consecutive runs, including unattributed work, without regrouping the visit. */
export function workReport(
	work: { text: string; unitId: string | null }[],
	units: WorkDraftInput["units"],
	text: string,
) {
	const ids = new Set(work.map((item) => item.unitId).filter(Boolean));
	if (ids.size < 2) return work.map((item) => item.text.trim()).join(" ");

	const names = distinctNames(units);
	// A partial set of headings can make an unnamed door read as the previous one.
	const headings = names.filter(({ pattern }) => pattern.test(text));
	const complete = [...ids].every((id) => headings.some((name) => name.id === id));
	let report = "";
	for (const [index, item] of work.entries()) {
		const start = item.unitId !== work[index - 1]?.unitId;
		if (index) report += start ? "\n" : " ";
		if (start && complete && item.unitId) {
			const heading = headings.find(({ id }) => id === item.unitId);
			if (
				heading &&
				!names.some(({ id, pattern }) => id === item.unitId && pattern.test(item.text))
			)
				report += heading.name + ": ";
		}
		report += item.text.trim();
	}
	return report;
}
