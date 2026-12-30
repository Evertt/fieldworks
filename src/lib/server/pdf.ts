/**
 * An A4 document as a PDF, written from top to bottom: an invoice, a work order. It keeps where the
 * next text goes (`y`), wraps texts to a width and starts a new page when one is full. Uses PDF's
 * standard Helvetica, so nothing is embedded: those fonts only have Western European characters,
 * and others become their base letter, or a question mark.
 */
import { type PDFFont, type PDFImage, PDFDocument, rgb, StandardFonts } from "pdf-lib";

import { brand } from "#lib/brand.ts";
import { companyLines, type Letterhead } from "#lib/company/index.ts";

import { dispositionHeader } from "./files/disposition.ts";

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 50;
export const colors = {
	black: rgb(0.1, 0.1, 0.12),
	muted: rgb(0.42, 0.45, 0.5),
	rule: rgb(0.85, 0.86, 0.88),
};

/** Helvetica lacks these letters, the before/after arrow and the minus on time adjustments. */
const plain: Record<string, string> = {
	Ł: "L",
	ł: "l",
	Đ: "D",
	đ: "d",
	ı: "i",
	"→": "->",
	"−": "-",
};

interface TextOptions {
	size?: number;
	bold?: boolean;
	muted?: boolean;
	/** `x` is where the text ends, not where it starts. */
	align?: "left" | "right";
}

interface SheetOptions {
	title: string;
	/** Whose document it is. */
	author: string;
	/** What heads each page after the first. */
	continued: string;
}

export async function pdfSheet({ title, author, continued }: SheetOptions) {
	const pdf = await PDFDocument.create();
	pdf.setTitle(title);
	pdf.setAuthor(author);
	pdf.setCreator(brand.name);
	const regular = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
	const fontOf = (options: TextOptions): PDFFont => (options.bold ? bold : regular);

	const supported = new Set(regular.getCharacterSet());
	const fits = (char: string) => supported.has(char.codePointAt(0)!);
	const clean = (text: string) =>
		text.replace(/./gsu, (char) => {
			if (fits(char)) return char;
			const base = (plain[char] ?? char).normalize("NFD").replace(/\p{M}/gu, "");
			return base && base.replace(/./gsu, (c) => (fits(c) ? "" : "?")) === "" ? base : "?";
		});

	const pages = [pdf.addPage([A4.width, A4.height])];
	/** Which of the pages is written on. */
	let at = 0;

	const sheet = {
		left: MARGIN,
		right: A4.width - MARGIN,
		width: A4.width - 2 * MARGIN,
		/** The baseline of the next text, from the bottom of the page. */
		y: A4.height - MARGIN,

		/** Writes `value` on the current line. */
		text: (value: string, x: number, options: TextOptions = {}) => {
			const { size = 10, align = "left" } = options;
			const font = fontOf(options);
			const content = clean(value);
			pages[at].drawText(content, {
				x: align === "right" ? x - font.widthOfTextAtSize(content, size) : x,
				y: sheet.y,
				size,
				font,
				color: options.muted ? colors.muted : colors.black,
			});
		},

		/** Splits `value` into lines that fit `width`. */
		wrap: (value: string, width: number, options: TextOptions = {}) => {
			const { size = 10 } = options;
			const font = fontOf(options);
			const lines: string[] = [];
			let current = "";
			for (let word of value.trim().split(/\s+/).map(clean)) {
				while (font.widthOfTextAtSize(word, size) > width) {
					if (current) lines.push(current);
					current = "";
					let cut = 1;
					while (cut < word.length && font.widthOfTextAtSize(word.slice(0, cut + 1), size) <= width)
						cut++;
					lines.push(word.slice(0, cut));
					word = word.slice(cut);
				}
				const next = current ? `${current} ${word}` : word;
				if (current && font.widthOfTextAtSize(next, size) > width) {
					lines.push(current);
					current = word;
				} else {
					current = next;
				}
			}
			if (current) lines.push(current);
			return lines;
		},

		/** Writes `value`, its own line breaks kept, in lines of `width`, on new pages as needed. */
		paragraph(
			value: string,
			{ x = MARGIN, width, ...options }: TextOptions & { x?: number; width?: number } = {},
		) {
			const { size = 10 } = options;
			for (const part of value.split(/\r?\n/)) {
				for (const row of sheet.wrap(part, width ?? sheet.right - x, options)) {
					sheet.ensure(size + 3);
					sheet.text(row, x, options);
					sheet.y -= size + 3;
				}
			}
		},

		/** A line across the page. */
		rule() {
			pages[at].drawLine({
				start: { x: MARGIN, y: sheet.y },
				end: { x: sheet.right, y: sheet.y },
				thickness: 0.5,
				color: colors.rule,
			});
		},

		/** Starts a new page if less than `needed` points are left. Answers whether it did. */
		ensure(needed: number) {
			if (sheet.y - needed >= MARGIN) return false;
			sheet.y = A4.height - MARGIN;
			at++;
			// There already, where the column beside this one went on.
			if (at < pages.length) {
				sheet.y -= 28;
				return true;
			}
			pages.push(pdf.addPage([A4.width, A4.height]));
			sheet.text(continued, MARGIN, { size: 9, muted: true });
			sheet.y -= 28;
			return true;
		},

		/** Writes `columns` beside each other, each at its `x`; goes on under the longest. */
		async columns(...columns: ((x: number, width: number) => void | Promise<void>)[]) {
			const start = { at, y: sheet.y };
			let end = start;
			const width = sheet.width / columns.length;
			for (const [index, write] of columns.entries()) {
				({ at } = start);
				sheet.y = start.y;
				await write(MARGIN + index * width, width - 20);
				if (at > end.at || (at === end.at && sheet.y < end.y)) end = { at, y: sheet.y };
			}
			({ at } = end);
			sheet.y = end.y;
		},

		/** Draws `image` with its top left corner at `x` and `top`, as large as fits. */
		image(image: PDFImage, x: number, top: number, width: number, height: number) {
			const size = image.scaleToFit(width, height);
			pages[at].drawImage(image, { x, y: top - size.height, ...size });
			return size;
		},

		/** The company's logo and details, under its name. */
		async letterhead(company: Letterhead) {
			const start = sheet.y - 8;
			const size = company.logo
				? sheet.image(await pdf.embedJpg(company.logo), MARGIN, start, 85, 45)
				: null;
			const offset = size ? size.width + 12 : 0;
			for (const part of companyLines(company)) {
				for (const row of sheet.wrap(part, sheet.width - offset, { size: 9 })) {
					sheet.y -= 13;
					sheet.text(row, MARGIN + offset, { size: 9, muted: true });
				}
			}
			sheet.y = Math.min(sheet.y, start - (size?.height ?? 0));
		},

		/**
		 * Draws a signature as large as fits: a PNG, as the signature pad makes them, or the lines of an
		 * SVG, as the demos' are. Answers whether it could: an unreadable one mustn't take the document
		 * down with it, but the caller has to say that there was one.
		 */
		async signature(data: string, x: number, top: number, width: number, height: number) {
			try {
				const [, svg] = /^data:image\/svg\+xml;base64,(.+)$/.exec(data) ?? [];
				if (!svg) {
					sheet.image(await pdf.embedPng(data), x, top, width, height);
					return true;
				}
				const drawing = atob(svg);
				const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(drawing) ?? [];
				const scale = Math.min(width / Number(w), height / Number(h));
				const lines = [...drawing.matchAll(/<path d="([^"]+)"/g)];
				if (!lines.length || !Number.isFinite(scale)) return false;
				for (const [, line] of lines) {
					pages[at].drawSvgPath(line, {
						x,
						y: top,
						scale,
						borderColor: colors.black,
						borderWidth: 2,
					});
				}
				return true;
			} catch (error) {
				console.error("A signature can't be drawn:", error);
				return false;
			}
		},
		save: () => pdf.save(),
	};
	return sheet;
}

/** A PDF as a response: shown in the browser, or with `download` saved, named `<name>.pdf`. */
export function pdfResponse(pdf: Uint8Array, name: string, { download = false } = {}) {
	return new Response(pdf as Uint8Array<ArrayBuffer>, {
		headers: {
			"content-type": "application/pdf",
			"content-disposition": dispositionHeader({ filename: `${name}.pdf`, inline: !download }),
			"cache-control": "private, no-store",
			"x-content-type-options": "nosniff",
		},
	});
}
