/**
 * SHLTR's units' demo documents (`equipment_document`): a manual and a CE declaration on its
 * Sectionaaldeur D-07 (the Apparatuur page's "Sectionaaldeur laaddok 07"), a manual on dock 08's
 * door, an inspection certificate and a drawing on Connect's units. Their files are small PDFs made
 * here, of one page that says what they are, put in the local file store (`PHOTOS_DIR`, `.photos` by
 * default) under keys that are the same each time the seed runs, so seeding again overwrites them.
 * On Cloudflare the store is an R2 bucket the seed doesn't reach: the export of the seeded database
 * carries the folder's files along, and the import puts them in the bucket (`cloudflare/import.ts`,
 * as CI fills staging).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import type { EquipmentDocumentKind } from "#lib/models.ts";
import { documentKey } from "#lib/server/files/keys.ts";

/** A demo document's title, kind and file name, and its PDF's lines. */
interface DocumentContent {
	title: string;
	kind: EquipmentDocumentKind;
	filename: string;
	lines: string[];
}

/** A demo document on the unit named `unit`. */
type DemoDocument = DocumentContent & { unit: string };

const demoDocuments: DemoDocument[] = [
	{
		unit: "Sectionaaldeur laaddok 07",
		title: "Gebruikershandleiding Crawford SD 4000",
		kind: "manual",
		filename: "Crawford-SD4000-gebruikershandleiding.pdf",
		lines: [
			"Crawford SD 4000 sectionaaldeur",
			"Gebruikershandleiding",
			"1. Bediening: open en sluit de deur met de drukknoppen naast de deur.",
			"2. Noodbediening: ontkoppel de aandrijving met de rode trekkoord.",
			"3. Onderhoud: laat de deur elk half jaar keuren door een monteur.",
		],
	},
	{
		unit: "Sectionaaldeur laaddok 07",
		title: "Prestatieverklaring en CE-verklaring SD 4000",
		kind: "declaration",
		filename: "SD4000-prestatieverklaring-CE.pdf",
		lines: [
			"Prestatieverklaring volgens EN 13241",
			"Product: Crawford SD 4000 industriële sectionaaldeur",
			"Windbelasting: klasse 3. Waterdichtheid: klasse 2.",
			"De fabrikant verklaart dat het product voldoet aan de CE-eisen.",
		],
	},
	{
		unit: "Sectionaaldeur laaddok 08",
		title: "Gebruikershandleiding Crawford SD 4000",
		kind: "manual",
		filename: "Crawford-SD4000-gebruikershandleiding.pdf",
		lines: [
			"Crawford SD 4000 sectionaaldeur",
			"Gebruikershandleiding",
			"Zie hoofdstuk 3 voor het onderhoud van de veren en kabels.",
		],
	},
	{
		unit: "Sectionaaldeur D-11",
		title: "Keuringscertificaat 2026",
		kind: "certificate",
		filename: "Keuringscertificaat-D-11-2026.pdf",
		lines: [
			"Keuringscertificaat",
			"Hörmann SPU F42 sectionaaldeur, Werkplaats",
			"Gekeurd en goedgekeurd volgens EN 12604 en EN 12453.",
		],
	},
	{
		unit: "Leveller L-03",
		title: "Maatschets dock 03",
		kind: "drawing",
		filename: "Maatschets-dock-03.pdf",
		lines: ["Maatschets dock 03", "Crawford DL 6080 dockleveller, 2000 x 3000 mm"],
	},
];

/** `text` in a PDF string: its brackets and backslashes escaped. */
const pdfText = (text: string) => text.replace(/[()\\]/g, (char) => `\\${char}`);

/**
 * A PDF of one A4 page with `lines` on it, the first as its heading, in Helvetica (WinAnsi, so
 * Dutch letters show): small, and valid enough for every browser's viewer.
 */
export function demoPdf(lines: readonly string[]): Uint8Array<ArrayBuffer> {
	const content = [
		"BT",
		"/F1 20 Tf 56 770 Td",
		`(${pdfText(lines[0])}) Tj`,
		"/F1 12 Tf",
		...lines.slice(1).map((line) => `0 -28 Td (${pdfText(line)}) Tj`),
		"ET",
	].join("\n");
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		`<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
	];
	let pdf = "%PDF-1.4\n";
	const offsets: number[] = [];
	objects.forEach((object, i) => {
		offsets.push(Buffer.byteLength(pdf, "latin1"));
		pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
	});
	const xref = Buffer.byteLength(pdf, "latin1");
	pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
	pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return new Uint8Array(Buffer.from(pdf, "latin1"));
}

/** A seeded document's file: its key in the store and its bytes. */
interface DemoFile {
	objectKey: string;
	bytes: Uint8Array;
}

/**
 * The tenant `organizationId`'s demo documents, on its units by name (`unitIds`), as rows to insert
 * and the files to put in the store once the seed's transaction has committed (`storeDemoFiles()`).
 */
export function generateDemoDocuments(
	organizationId: string,
	unitIds: ReadonlyMap<string, number>,
) {
	return documentRows(
		organizationId,
		demoDocuments.map((document) => ({ ...document, equipmentId: unitIds.get(document.unit) })),
	);
}

/** A Salvo Connect asset, as its documents need it (by the draft's id). */
interface SalvoAsset {
	id: number;
	category: string;
	model: string;
	customerId: number;
}

/** What each kind of Salvo asset's manual says. */
const salvoManuals: Record<string, string[]> = {
	salvo_cabinet: [
		"1. De dockdeur gaat pas open als de Wheel-Lok het wiel vergrendelt en de sleutel in de kast zit.",
		"2. Noodstop: druk de rode knop in; de dock blijft geblokkeerd tot de knop is ontgrendeld.",
		"3. Het paneel toont de status: groen vrij, oranje bezet, rood storing.",
		"4. Onderhoud elk half jaar, keuring jaarlijks (NEN-EN-ISO 14119).",
	],
	wheel_lok: [
		"1. Zet de Wheel-Lok voor het achterwiel van de oplegger; de sensor meldt het wiel aan de kast.",
		"2. Pas als de wielkeg vergrendelt geeft de schakelkast de dockdeur vrij.",
		"3. Na het laden: deur dicht, sleutel terug, Wheel-Lok terug in de parkeerstand.",
		"4. Houd de rail vrij van vuil en ijs; controleer de arm na elke aanrijding.",
	],
	key_interlock: [
		"1. De sleutel van de chauffeur wordt gewisseld tegen de sleutel van de dock.",
		"2. Zolang de sleutel in de interlock zit, kan de vrachtwagen niet wegrijden.",
		"3. Een verloren sleutel nooit vervangen door een kopie: meld het via de QR-code.",
	],
	dock_light: [
		"1. Rood: niet wegrijden, er wordt geladen of gelost.",
		"2. Groen: dock vrijgegeven, de chauffeur mag wegrijden.",
		"3. Het licht volgt de schakelkast; een licht dat niet wisselt is een storing.",
	],
};

/**
 * Salvo Connect's assets' documents: every asset its model's manual, and the pitch's distribution
 * centre's (`heroCustomerId`, a draft id) also their keuring report and, on the control cabinets,
 * the EC declaration, so its QR pages show what a customer gets. `equipmentId` gives an asset's
 * row id by its draft id.
 */
export function generateSalvoDocuments(
	organizationId: string,
	assets: readonly SalvoAsset[],
	heroCustomerId: number,
	equipmentId: (draftId: number) => number,
) {
	const year = new Date().getFullYear();
	const documents = assets.flatMap((asset) => {
		const slug = asset.model.replace(/[^\w]+/g, "-");
		const id = equipmentId(asset.id);
		const own: (DocumentContent & { equipmentId: number })[] = [
			{
				equipmentId: id,
				title: `Gebruikershandleiding ${asset.model}`,
				kind: "manual",
				filename: `Castell-${slug}-gebruikershandleiding.pdf`,
				lines: [
					`Castell ${asset.model}`,
					"Gebruikershandleiding",
					...(salvoManuals[asset.category] ?? []),
				],
			},
		];
		if (asset.customerId !== heroCustomerId) return own;
		own.push({
			equipmentId: id,
			title: `Keuringsrapport ${year}`,
			kind: "certificate",
			filename: `Keuringsrapport-${slug}-${year}.pdf`,
			lines: [
				"Keuringsrapport Salvo dock safety",
				`Castell ${asset.model}`,
				"Gekeurd en goedgekeurd volgens NEN-EN-ISO 14119 en de instructies van de fabrikant.",
				"Uitgevoerd door SHLTR, Salvo Connect servicepartner Benelux.",
			],
		});
		if (asset.category === "salvo_cabinet") {
			own.push({
				equipmentId: id,
				title: `EG-verklaring van overeenstemming ${asset.model}`,
				kind: "declaration",
				filename: `${slug}-EG-verklaring.pdf`,
				lines: [
					"EG-verklaring van overeenstemming",
					`Product: Castell ${asset.model} dock safety schakelkast`,
					"Voldoet aan de Machinerichtlijn 2006/42/EG en de EMC-richtlijn 2014/30/EU.",
				],
			});
		}
		return own;
	});
	return documentRows(organizationId, documents);
}

/** The rows and files of `documents` on their units, keyed by their place in the list. */
function documentRows(
	organizationId: string,
	documents: readonly (DocumentContent & { equipmentId: number | undefined })[],
) {
	const rows = [];
	const files: DemoFile[] = [];
	for (const [i, { equipmentId, ...document }] of documents.entries()) {
		if (equipmentId === undefined) continue;
		const bytes = demoPdf(document.lines);
		const objectKey = documentKey(organizationId, "pdf", `seed-${i + 1}`);
		rows.push({
			organizationId,
			equipmentId,
			title: document.title,
			kind: document.kind,
			objectKey,
			contentType: "application/pdf",
			size: bytes.byteLength,
			filename: document.filename,
		});
		files.push({ objectKey, bytes });
	}
	return { rows, files };
}

/** Puts the demo documents' `files` in the local file store (`PHOTOS_DIR`, else `.photos`). */
export async function storeDemoFiles(files: readonly DemoFile[]) {
	const folder = resolve(process.env.PHOTOS_DIR || ".photos");
	for (const { objectKey, bytes } of files) {
		const path = join(folder, objectKey);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, bytes);
	}
}
