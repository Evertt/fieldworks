/** `filename` as a header's quoted string: ASCII only, without quotes or backslashes. */
const asciiName = (filename: string) =>
	filename.normalize("NFKD").replace(/[^\x20-\x7e]|["\\]/g, "_");

/**
 * A `Content-Disposition`: whether the file opens in the browser (`inline`) or is saved, and the name
 * it's saved by, in UTF-8 too (RFC 6266).
 */
export const dispositionHeader = ({ filename, inline }: { filename: string; inline: boolean }) =>
	`${inline ? "inline" : "attachment"}; filename="${asciiName(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
