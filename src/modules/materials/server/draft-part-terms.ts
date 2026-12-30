// These words describe the visit, counts or variant attributes. As standalone name
// matches they can exhaust the shortlist before the relevant parts reach it.
const filler = new Set(
	`voor naar door deze geen niet alleen volgende keer nieuwe twee drie vier beide links rechts boven onder deuren deur
	with from this that were have next time bring used only three four both left right doors`.split(
		/\s+/,
	),
);

// Expand the search, never choose a substitute. Keep the original term and every
// visible variant, including labels in the other language.
const aliases = [
	["afstandsbediening", "handzender", "remote", "handset", "handheld transmitter", "fob", "keyfob"],
	[
		"looprol",
		"loopwiel",
		"rolletje",
		"wieltje",
		"wiel",
		"roller",
		"trackroller",
		"geleideroller",
		"wheel",
	],
	["fotocel", "lichtsluis", "lichtoog", "photocell", "photo eye", "photo-eye", "photoeye"],
	[
		"bodemstrip",
		"bodemrubber",
		"onderrubber",
		"bodemafdichting",
		"onderafdichting",
		"bottom seal",
		"sweep",
		"weatherstrip",
	],
	["aanrijblok", "stootblok", "buffer", "stootbuffer", "bumper"],
	["trekkoord", "ontgrendelingskoord", "pull rope", "pull cord", "release cord"],
	["staalkabel", "hefkabel", "liftkabel", "lifting cable", "wire rope"],
	["torsieveer", "torsion spring"],
	["scharnier", "hinge"],
	["lager", "bearing"],
	["aandrijving", "operator", "motor"],
	["eindkap", "end cap", "endcap"],
];

const phrases = new Set(aliases.flat().filter((term) => term.includes(" ")));

export function draftPartTerms(words: string[]) {
	const terms = new Set<string>();
	for (let i = 0; i < words.length; i++) {
		const word = words[i];
		const pair = word + " " + words[i + 1]?.replace(/s$/, "");
		if (phrases.has(pair)) {
			// A wire rope and a pull rope belong to different families.
			terms.add(pair);
			i++;
			continue;
		}
		if (word.length > 48 || filler.has(word) || (word.length < 4 && !["fob", "cap"].includes(word)))
			continue;
		terms.add(word);
		const root = word.replace(/([a-z])\1en$/, "$1").replace(/(?:en|s)$/, "");
		if (root.length >= 3) terms.add(root);
		terms.add(word.replace(/([aeou])([a-z])en$/, "$1$1$2").replace(/ies$/, "y"));
	}
	for (const group of aliases) {
		if (group.some((term) => terms.has(term))) {
			for (const term of group) terms.add(term);
		}
	}

	// “Mounting kit for X” names X only to say what the kit fits. Exact SKUs
	// are matched separately, even if the explanation never says "kit".
	const kit = words.some((word) =>
		/^(?:kits?$|mounting$|montageset|montagekit|bevestigingsset)/.test(word),
	);
	return {
		// Keep Dutch compounds (print in besturingsprint), but exclude
		// controller, Europe and capacitor for roller, rope and cap.
		patterns: [...terms].map((term) => {
			if (/^(roller|rope|cord|fob)s?$/.test(term)) return "*[^a-z0-9]" + term + "*";
			if (/^caps?$/.test(term)) return "*[^a-z0-9]" + term + "[^a-z0-9]*";
			return "*" + term + "*";
		}),
		skipPrefixes: kit
			? []
			: ["montageset voor ", "montagekit voor ", "bevestigingsset voor ", "mounting kit for "],
	};
}
