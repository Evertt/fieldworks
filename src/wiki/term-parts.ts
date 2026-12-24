/** The terms in a text of the wiki's messages: `[[gate|the gate]]` is the term `gate`, shown as "the gate". */
import type { TermId } from "./terms.ts";

/** A piece of a text: plain, or words that open the explanation of `term`. */
export interface TermPart {
	text: string;
	term?: TermId;
}

/** `text` in its plain pieces and its terms, in order. */
export function termParts(text: string): TermPart[] {
	return text.split(/(\[\[[^\]]+\]\])/).flatMap((piece): TermPart[] => {
		if (!piece) return [];
		const match = /^\[\[([\w-]+)\|(.+)\]\]$/.exec(piece);
		return [match ? { text: match[2], term: match[1] as TermId } : { text: piece }];
	});
}
