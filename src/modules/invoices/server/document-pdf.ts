/**
 * A billing document as a PDF (A4), laid out like its page from the same `documentView()`
 * (`../document.ts`): who it's from and for, its dates, lines and totals. Made
 * per request, in the request's language (the lines are as they were billed). A credit note is
 * headed "Credit note" ("Creditnota").
 */
import type { Letterhead } from "#lib/company/index.ts";
import { letterhead } from "#lib/company/server/index.ts";
import { formatCents, formatNumber } from "#lib/i18n/index.ts";
import { pdfResponse, pdfSheet } from "#lib/server/pdf.ts";

import { type BillingDocument, documentView } from "../document.ts";
import { invoicesLabels } from "../labels.ts";

/** What heads each kind, and its next pages. */
const headings = {
	invoice: { heading: m.invoices_pdf_heading, continued: m.invoices_pdf_continued },
	creditNote: {
		heading: m.invoices_pdf_credit_heading,
		continued: m.invoices_pdf_credit_continued,
	},
};

export async function documentPdf(doc: BillingDocument, company?: Letterhead): Promise<Uint8Array> {
	const view = documentView(doc);
	const sheet = await pdfSheet({
		title: view.title,
		author: doc.organization,
		continued: headings[doc.kind].continued({ organization: doc.organization, number: doc.number }),
	});
	const { left, right, text, wrap } = sheet;
	/** Where the columns of the lines table end (right-aligned). */
	const columns = { quantity: 370, unitPrice: 455, amount: right };

	const tableHeader = () => {
		text(m.invoices_description_column(), left, { size: 9, muted: true });
		text(m.invoices_quantity(), columns.quantity, { size: 9, muted: true, align: "right" });
		text(m.invoices_unit_price(), columns.unitPrice, { size: 9, muted: true, align: "right" });
		text(m.invoices_amount(), columns.amount, { size: 9, muted: true, align: "right" });
		sheet.y -= 8;
		sheet.rule();
		sheet.y -= 16;
	};

	/** Starts a new page, with the table's header, if less than `needed` points are left. */
	const ensure = (needed: number) => {
		if (sheet.ensure(needed)) tableHeader();
	};

	// --- Header ---------------------------------------------------------------------------------
	text(doc.organization, left, { size: 18, bold: true });
	text(headings[doc.kind].heading(), right, { size: 18, bold: true, align: "right" });
	sheet.y -= 20;
	text(doc.number, right, { size: 11, align: "right" });
	// Its status, unless it's simply sent.
	const state = doc.kind === "invoice" ? doc.state : doc.status;
	if (state !== "sent") {
		const label =
			doc.kind === "invoice"
				? invoicesLabels.label("invoiceState", doc.state)
				: invoicesLabels.label("creditNoteState", doc.status);
		sheet.y -= 16;
		text(label.toUpperCase(), right, {
			size: 11,
			bold: true,
			muted: true,
			align: "right",
		});
	}

	if (company) await sheet.letterhead(company);
	// --- Bill to and dates ----------------------------------------------------------------------
	sheet.y -= 36;
	const top = sheet.y;
	text(m.invoices_bill_to(), left, { size: 9, muted: true });
	sheet.y -= 15;
	const { customer } = doc;
	for (const [value, bold] of [
		[customer.name, true],
		[m.invoices_attention({ name: customer.contactName }), false],
		[`${customer.city}, ${customer.country}`, false],
		[customer.email, false],
		[m.invoices_customer_code({ code: customer.code }), false],
	] as const) {
		text(value, left, { bold });
		sheet.y -= 14;
	}
	const bottom = sheet.y;

	sheet.y = top;
	for (const { label, value } of view.dates) {
		text(label, right - 150, { size: 9, muted: true });
		text(value, right, { align: "right" });
		sheet.y -= 15;
	}
	sheet.y = Math.min(sheet.y, bottom) - 24;
	if (view.reason) {
		text(view.reason, left);
		sheet.y -= 28;
	}

	// --- Lines ----------------------------------------------------------------------------------
	tableHeader();
	const descriptionWidth = columns.quantity - 60 - left;
	for (const item of doc.lines) {
		const description = wrap(item.description, descriptionWidth);
		const detail = item.detail ? wrap(item.detail, descriptionWidth, { size: 8 }) : [];
		ensure(description.length * 13 + detail.length * 11 + 10);
		text(formatNumber(item.quantity), columns.quantity, { align: "right" });
		text(formatCents(item.unitPrice), columns.unitPrice, { align: "right" });
		text(formatCents(item.amount), columns.amount, { align: "right" });
		for (const part of description) {
			text(part, left);
			sheet.y -= 13;
		}
		for (const part of detail) {
			text(part, left, { size: 8, muted: true });
			sheet.y -= 11;
		}
		sheet.y -= 6;
	}
	if (!doc.lines.length) {
		text(m.invoices_nothing_yet(), left, { muted: true });
		sheet.y -= 19;
	}

	// --- Totals ---------------------------------------------------------------------------------
	ensure(80);
	sheet.rule();
	sheet.y -= 18;
	for (const { label, value, total } of view.totals) {
		text(label, columns.unitPrice, { bold: total, align: "right" });
		text(formatCents(value), columns.amount, { bold: total, align: "right" });
		sheet.y -= 16;
	}

	// --- Closing --------------------------------------------------------------------------------
	sheet.y -= 16;
	for (const paragraph of view.closing.flatMap((each) => each.split("\n"))) {
		for (const part of wrap(paragraph, sheet.width, { size: 9 })) {
			ensure(14);
			text(part, left, { size: 9, muted: true });
			sheet.y -= 13;
		}
	}

	return sheet.save();
}

/** The document's PDF as a download, named after its number. */
export const documentResponse = async (doc: BillingDocument) =>
	pdfResponse(await documentPdf(doc, await letterhead()), doc.number, { download: true });
