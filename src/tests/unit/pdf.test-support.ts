import { inflateSync } from "node:zlib";

/** The texts a PDF shows, in order: its content streams' strings, as pdf-lib writes them. */
export function pdfTexts(bytes: Uint8Array) {
	const raw = Buffer.from(bytes);
	const texts: string[] = [];
	let at = 0;
	for (;;) {
		const start = raw.indexOf("stream", at);
		if (start < 0) break;
		const from = raw[start + 6] === 0x0d ? start + 8 : start + 7;
		const end = raw.indexOf("endstream", from);
		at = end + 9;
		let content: string;
		try {
			content = inflateSync(raw.subarray(from, end)).toString("latin1");
		} catch {
			content = raw.subarray(from, end).toString("latin1");
		}
		for (const [, hex] of content.matchAll(/<([0-9A-Fa-f]+)> Tj/g)) {
			// WinAnsi, the standard fonts' encoding: Latin-1 but for the euro sign.
			texts.push(Buffer.from(hex, "hex").toString("latin1").replaceAll("\x80", "€"));
		}
	}
	return texts;
}
