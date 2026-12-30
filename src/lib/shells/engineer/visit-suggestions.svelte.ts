/** Only the fields the optional forms can use. The proposal lives with this visit's editor. */
interface Suggestions {
	parts: {
		action: "used" | "bring";
		evidence: string;
		candidateIds: string[];
		quantity: number | null;
		unit: string | null;
	}[];
	findings: { unitId: string | null; evidence: string; text: string }[];
	followUp: { text: string; unitId: string | null }[];
}

type Part = Suggestions["parts"][number];
type Finding = Suggestions["findings"][number];

const lineKey = (part: Part) =>
	JSON.stringify([part.evidence, part.quantity, part.unit, part.candidateIds.toSorted()]);

export class VisitSuggestions {
	#proposal = $state.raw<Suggestions>();
	#used = $state.raw<Part[]>([]);
	#pending: Part[] = [];
	#findings = $state.raw<Finding[]>([]);

	offer(proposal: Suggestions) {
		this.#proposal = proposal;
		this.#pending = [];
		this.#findings = proposal.findings;
		const used = proposal.parts.filter((part) => part.action === "used" && part.quantity !== null);
		this.#used = [...new Map(used.map((part) => [lineKey(part), part])).values()];
	}

	clear(proposal: Suggestions) {
		if (proposal !== this.#proposal) return;
		this.#proposal = undefined;
		this.#pending = [];
		this.#used = [];
		this.#findings = [];
	}

	followUp(index: number) {
		const item = this.#proposal?.followUp[index];
		if (!item) return;
		return {
			description: item.text.trim(),
			unitId: item.unitId === null ? undefined : Number(item.unitId),
		};
	}

	findings(unitId: number) {
		return this.#findings.filter((item) => item.unitId === String(unitId));
	}

	/** Once chosen for a point, the checklist owns the remark, including any failed save. */
	useFinding(item: Finding) {
		if (!this.#findings.includes(item)) return false;
		this.#findings = this.#findings.filter((other) => other !== item);
		return true;
	}

	get used() {
		return this.#used;
	}

	/** Consume a suggestion even if the form remounts or a second tap is already on its way. */
	take(part: Part, applied: boolean) {
		if (!this.#used.includes(part)) return false;
		this.#used = this.#used.filter((item) => item !== part);
		if (applied) this.#pending.push(part);
		return true;
	}

	/** A discarded draft can offer its suggestions again, with the new totals. */
	finishMaterials(saved: boolean) {
		if (!saved && this.#pending.length) this.#used = [...this.#pending, ...this.#used];
		this.#pending = [];
	}
}
