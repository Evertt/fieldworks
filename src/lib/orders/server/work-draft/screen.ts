/**
 * What of an engineer's explanation may leave for a model: no private notes, codes, contact details
 * or prices. A conservative screen, which refuses what it can't split safely. It cannot anonymize
 * field reports.
 */
const privateNote =
	/\b(?:(?:private|confidential|priv[ée]|vertrouwelijke?|secret|geheime?)(?:[ -]?(?:notes?|notitie))?|staff only|alleen intern|(?:internal|intern(?:e)?)(?:[ -](?:notes?|notitie)|(?=\s*:)))(?!\p{L})/iu;
const credential =
	/\b(?:passwords?|wachtwoord(?:en)?|passphrase|pin(?=\s*[:=]|\s+(?:is\s+)?\d)|(?:pin|pass|access|entry|door|gate|alarm|key)[ -]codes?|(?<!fault |error )(?!(?:fout|storings|error|fault)codes?\b)\p{L}*codes?|api[ -]?key)\b/iu;
const contact = /sk-ant-|\S+@\S+|(?:\+\d{1,3}|\b0)(?:[ ().-]*\d){8,}\b/i;
const price =
	/\p{Sc}|\d\s*(?:eur|usd|gbp|euros?|dollars?|pounds?|cents?)\b|\b(?:eur|usd|gbp|euros?|dollars?|pounds?|cents?)\s*\d|\b(?:price|costs?|prijs|kosten)\s*[:=]?\s*\d/iu;
// “2 euro cilinders” counts lock cylinders. Other amounts on the same line still matter.
const euroCylinder = /\beuro[ -](?:c[yi]linders|\d+\/\d+ c[yi]linders?)\b/gi;
const hasPrice = (value: string) => price.test(value.replace(euroCylinder, " "));
/** A bare number that could be a PIN: no time range, serial number or measurement. */
export const digits =
	/(?<![\p{L}\d-])\d{4,}(?![\p{L}\d:-]|\s*(?:mm|cm|m|kg|g|ml|l|rpm|v|w|kw)\b)/iu;
const words = (value: string) => value.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
const sensitive = (value: string) =>
	privateNote.test(value) || credential.test(value) || contact.test(value) || hasPrice(value);

// Only a single credential at the end of a clause has a safe boundary.
// Do not truncate a later correction or send the value again elsewhere.
function visibleParts(text: string) {
	if (contact.test(text) || hasPrice(text)) return;
	const hidden = new Set<string>();
	const secrets = new Set<string>();
	if (!privateNote.test(text) && !credential.test(text) && !digits.test(text))
		return { text, hidden, secrets };
	const visible: string[] = [];
	let privateContext = false;
	let onlyNotes = true;
	for (const sentence of text.trim().split(/(?<=[.!?;])\s+|[ \t]*[\r\n]\s*/)) {
		const note = privateNote.exec(sentence);
		if (note && sentence.slice(0, note.index).trim()) return;
		const body = note ? sentence.slice(note.index + note[0].length) : sentence;
		const marker = credential.exec(body);
		const prefix = marker && body.slice(0, marker.index).trim();
		if (marker) {
			const tail = body.slice(marker.index + marker[0].length).trim();
			const value = /^(?:[:=]\s*|is\s+)?([\w-]+|\d+(?: +\d+)+)[.!?;]?$/i.exec(tail)?.[1];
			if (!value || (!/\d/.test(value) && !/^[:=]/.test(tail))) return;
			for (const word of words(value)) secrets.add(word);
			secrets.add(words(value).join(""));
		}
		if (note) {
			if (!/[\p{L}\d]/u.test(body)) return;
			// More sentences after a private note may still be private.
			privateContext = true;
			for (const word of words(body)) if (word.length >= 3) hidden.add(word);
			continue;
		}
		if (privateContext) return;
		onlyNotes = false;
		if (marker && (!prefix || /^(?:used|gebruikt)$/i.test(prefix))) continue;
		const work = marker ? /^(.+)\s+(?:with|using|met|via)$/i.exec(prefix ?? "")?.[1] : sentence;
		if (!work || sensitive(work) || digits.test(work)) return;
		visible.push(work);
	}
	if (!visible.length && !onlyNotes) return;
	const result = visible.join("\n");
	const compact = words(result).join("");
	for (const secret of secrets) {
		if (compact.includes(secret)) return;
		hidden.add(secret);
	}
	for (const word of words(result)) hidden.delete(word);
	return { text: result, hidden, secrets };
}

/** Headings may use only equipment mentioned in the public part of the explanation. */
export function visibleWorkText(text: string) {
	return visibleParts(text)?.text ?? "";
}

/** The passage that may be sent, and which labels or answers would repeat what was held back.
 * Nothing if the text as a whole can't be shared. */
export function screen(explanation: string) {
	const screened = visibleParts(explanation);
	if (!screened) return;
	const { text, hidden, secrets } = screened;
	return {
		text,
		withheld: (value: string) => {
			const tokens = words(value);
			const compact = tokens.join("");
			for (const secret of secrets) if (compact.includes(secret)) return true;
			return sensitive(value) || tokens.some((word) => hidden.has(word));
		},
	};
}
