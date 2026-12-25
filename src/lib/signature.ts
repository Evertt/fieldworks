import * as v from "valibot";
/**
 * A signature as drawn on the canvas: a PNG data URL, at most this long (a drawn one is some tens of
 * thousands). The completion form sends two, which with the rest of the form stay under the
 * smallest request body a deploy takes: adapter-node's default `BODY_SIZE_LIMIT`, 512 KB (Vercel's
 * functions take 4.5 MB, Workers 100 MB), so a larger one gets the form's message, not a 413.
 */
export const MAX_SIGNATURE_LENGTH = 200_000;

/** What every PNG starts with. */
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The largest side a drawing may have, in pixels: a pad's is some hundreds, times the screen's density. */
const MAX_SIDE = 10_000;

/** A PNG's checksum of a piece (CRC-32), as the piece ends with. */
function checksum(bytes: Uint8Array) {
	let crc = ~0;
	for (const byte of bytes) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
	}
	return ~crc >>> 0;
}

/**
 * Whether `url` is a whole PNG: its header, a size, and every piece up to its end, each as
 * its checksum says. One cut short or damaged on the way would be stored as a signature that nothing can show.
 */
function isDrawing(url: string) {
	const [, data] = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(url) ?? [];
	if (!data || data.length % 4) return false;
	const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
	if (bytes.length < 45 || PNG.some((byte, at) => bytes[at] !== byte)) return false;
	const view = new DataView(bytes.buffer);
	const sides = [view.getUint32(16), view.getUint32(20)];
	if (sides.some((side) => side < 1 || side > MAX_SIDE)) return false;
	let at = 8;
	let drawn = false;
	while (at + 12 <= bytes.length) {
		const kind = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
		if (at === 8 && kind !== "IHDR") return false;
		if (kind === "IDAT") drawn = true;
		const end = at + 8 + view.getUint32(at);
		if (end + 4 > bytes.length) return false;
		if (checksum(bytes.subarray(at + 4, end)) !== view.getUint32(end)) return false;
		at = end + 4;
		if (kind === "IEND") return drawn && at === bytes.length;
	}
	return false;
}

/** What a drawing from the signature pad is: a PNG as a data URL, or nothing yet. */
const drawing = () =>
	[
		v.maxLength<string, number, () => string>(MAX_SIGNATURE_LENGTH, m.portal_signature_too_large),
		v.check<string, () => string>(
			(value) => value === "" || value.length > MAX_SIGNATURE_LENGTH || isDrawing(value),
			m.portal_signature_not_image,
		),
	] as const;

/**
 * A signature from the signature pad, the customer's or the engineer's (`required` says who must
 * sign).
 */
export const signature = (required = m.portal_signature_required) =>
	v.pipe(v.string(), v.nonEmpty(required), ...drawing());

/** A signature that may be left out; the form says when it may. */
export const optionalSignature = () => v.optional(v.pipe(v.string(), ...drawing()), "");
