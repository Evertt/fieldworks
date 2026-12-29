/** Text on the label is untrusted. Keep the original value alongside a search key. */
export interface LabelEntry {
	id: number;
	name: string;
	serial?: string;
	model?: string;
	article?: string;
	supplierCode?: string | null;
}

type Key = "serial" | "model" | "article" | "unknown";

const marker =
	/\b(?:(?<serial>s\s*\/\s*n|sn|serial|serienummer|serie|ser\.?)|(?<model>model|type|mod\.?)|(?<article>artikelnummer|artikel|article|art\.?|part|p\s*\/\s*n|sku))(?:\s*(?:no\.?|nr\.?|number))?(?:\s*[:#]\s*|\s+|$)/gi;

const searchKey = (value: string) => value.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, "");
const similar = (key: string) => key.replaceAll("O", "0");

/** Vision can put the name and value in separate observations. Ignore descriptive prose and
 * URLs; a bare number may narrow the list but never names a field on our record. */
export function labelValues(lines: readonly string[]) {
	const values: { field: Key; value: string }[] = [];
	const pending: Key[] = [];
	function add(field: Key, value: string) {
		if (
			value.length > 64 ||
			!/^[\p{L}\p{N} ._/-]+$/u.test(value) ||
			(field === "unknown" && !/\d/u.test(value)) ||
			searchKey(value).length < 3
		)
			return;
		if (!values.some((item) => item.field === field && item.value === value))
			values.push({ field, value });
	}

	for (const line of lines) {
		const text = line.trim();
		const names = [...text.matchAll(marker)];
		if (!names.length) {
			add(pending.shift() ?? "unknown", text);
			continue;
		}
		for (const [i, match] of names.entries()) {
			const field: Key = match.groups?.serial
				? "serial"
				: match.groups?.model
					? "model"
					: "article";
			const value = text.slice(match.index + match[0].length, names[i + 1]?.index).trim();
			if (value) add(field, value);
			else pending.push(field);
		}
	}
	return values;
}

export function labelMatches(
	entries: readonly LabelEntry[],
	values: ReturnType<typeof labelValues>,
) {
	const serials = values.filter((item) => item.field === "serial");
	return entries
		.flatMap((entry) => {
			let strength = 0;
			// A shared model must not turn a conflicting serial into a match.
			for (const { field, value } of entry.serial && serials.length ? serials : values) {
				const shown = searchKey(value);
				const candidates =
					field === "article"
						? [entry.article, entry.supplierCode]
						: field === "model"
							? [entry.model, entry.article, entry.supplierCode]
							: field === "serial"
								? [entry.serial]
								: [entry.article, entry.supplierCode, entry.model, entry.serial];
				for (const code of candidates) {
					if (!code) continue;
					const key = searchKey(code);
					if (shown === key) strength = 2;
					else if (shown.length >= 4 && similar(key).includes(similar(shown)))
						strength = Math.max(1, strength);
				}
			}
			return strength ? [{ entry, strength }] : [];
		})
		.sort((a, b) => b.strength - a.strength);
}
