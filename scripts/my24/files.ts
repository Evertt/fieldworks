import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, resolve } from "node:path";

import {
	documentTypes,
	MAX_DOCUMENT_BYTES,
	MAX_DOCUMENT_TITLE,
	type DocumentType,
} from "../../src/lib/documents.ts";
import {
	locationDocumentPrefix,
	documentPrefix,
	orderDocumentPrefix,
	photoPrefix,
} from "../../src/lib/server/files/keys.ts";
import { sniffType } from "../../src/lib/server/files/types.ts";
import type { orders } from "./orders.ts";
import type { equipment } from "./people.ts";
import { hash, type Plan } from "./plan.ts";
import { instant, lookup } from "./source.ts";

function inside(root: string, key: string) {
	if (!key || isAbsolute(key) || key.includes("\\") || key.includes(":"))
		throw Error("expected relative media path");
	let path = resolve(root);
	for (const part of key.split("/")) {
		if (!part || part === "." || part === "..") throw Error("unsafe media path");
		path = resolve(path, part);
		if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw Error("media symlink refused");
	}
	return path;
}
function read(path: string) {
	const info = lstatSync(path);
	if (!info.isFile() || !info.size || info.size > MAX_DOCUMENT_BYTES)
		throw Error("invalid file or size");
	return readFileSync(path);
}
export function files(
	p: Plan,
	{ units, locations }: ReturnType<typeof equipment>,
	{ jobs, assignment }: ReturnType<typeof orders>,
	publish: boolean,
) {
	const root = inside(p.source.folder, "files");
	const absent = new Set(p.source.manifest.missing);
	/** The file, or why it can't come along: lost before the export, or of a kind or size we refuse. */
	function load(file: string) {
		const path = inside(root, file);
		if (absent.has(file)) return "missing file";
		const { size } = lstatSync(path);
		if (!size || size > MAX_DOCUMENT_BYTES) return "empty or too large file";
		const bytes = read(path);
		const type = sniffType(bytes, Object.keys(documentTypes) as DocumentType[]);
		return type ? { type, bytes, path } : "unsupported file type";
	}
	const picture = (file: string) => {
		const found = load(file);
		return typeof found !== "string" && found.type === "image/png"
			? "data:image/png;base64," + found.bytes.toString("base64")
			: null;
	};
	const positions = new Map<number, number>();
	function attach(
		key: string,
		file: string,
		title: string,
		id: number,
		at: number,
		kind: "order" | "unit" | "mobile" | "location",
		description?: string,
	) {
		if (!file) {
			p.skip("empty file", key + " empty file field");
			return;
		}
		const found = load(file);
		if (typeof found === "string") {
			p.skip(found, key + " " + found);
			return;
		}
		const { type, bytes, path } = found;
		const digest = hash(bytes);
		const photo = kind === "mobile" && type.startsWith("image/") && publish;
		if (kind === "mobile" && !photo && type.startsWith("image/"))
			p.review.push(key + " image retained as a private document");
		const prefix =
			kind === "location"
				? locationDocumentPrefix
				: kind === "unit"
					? documentPrefix
					: photo
						? photoPrefix
						: orderDocumentPrefix;
		const object_key = prefix(p.org) + hash(key + ":" + digest) + "." + documentTypes[type];
		p.files.set(object_key, { path, digest });
		const stored = { object_key, content_type: type, size: bytes.length, created_at: at };
		if (photo) {
			const position = positions.get(id) ?? 0;
			positions.set(id, position + 1);
			p.put("order_photo", key, { ...stored, order_id: id, position });
			return;
		}
		const filename = basename(file);
		const document = {
			...stored,
			filename,
			title: (title || filename).slice(0, MAX_DOCUMENT_TITLE),
		};
		if (kind === "location") {
			p.put("location_document", key, {
				...document,
				description: description || null,
				location_id: id,
			});
			p.review.push(key + " location documents are visible to location readers");
		} else if (kind === "unit") {
			p.put("equipment_document", key, { ...document, equipment_id: id, kind: "other" });
			p.review.push(key + " equipment documents are visible to unit readers");
		} else p.put("order_document", key, { ...document, order_id: id, customer_visible: 0 });
	}
	const job = (id: string) => lookup(jobs, id, "order");
	p.each("equipment_locationdocument", (r) =>
		attach(
			"location:" + r.id,
			r.file,
			r.name,
			lookup(locations, r.location_id, "location").id,
			instant(r.created),
			"location",
			r.description,
		),
	);
	p.each("equipment_equipmentdocument", (r) =>
		attach(
			"equipment:" + r.id,
			r.file,
			r.name,
			lookup(units, r.equipment_id, "equipment").id,
			instant(r.created),
			"unit",
		),
	);
	p.each("order_orderdocument", (r) =>
		attach("order:" + r.id, r.file, r.name, job(r.order_id).id, instant(r.created), "order"),
	);
	p.each("mobile_assignedorderdocument", (r) =>
		attach(
			"mobile:" + r.id,
			r.document,
			r.name,
			job(assignment(r).order_id).id,
			instant(r.created),
			"mobile",
		),
	);
	p.each("order_order", (r) => {
		if (r.workorder_location)
			attach(
				"pdf:" + r.id,
				r.workorder_location,
				"Work order",
				job(r.id).id,
				instant(r.created),
				"order",
			);
	});
	const signed = new Set<number>();
	p.each("mobile_assignedorderworkorder", (r) => {
		const task = assignment(r);
		const order = job(task.order_id);
		const key = "report:" + r.id;
		const at = task.ended ? instant(task.ended) : order.created;
		if (r.description_work)
			p.put("order_note", key, { order_id: order.id, text: r.description_work, created_at: at });
		const worker = r.signature_user || r.signature_engineer;
		const customer = r.signature_customer;
		const signedAt = p.source.manifest.signedAt?.[r.id];
		const canSign =
			customer &&
			r.signature_name_customer &&
			task.ended &&
			order.status === "completed" &&
			!signed.has(order.id);
		const signature = signedAt && canSign ? picture(customer) : null;
		const countersigned = canSign && worker ? picture(worker) : null;
		if (signedAt && signature && (!worker || countersigned)) {
			p.put("order_signoff", key, {
				order_id: order.id,
				signer_name: r.signature_name_customer,
				signature,
				engineer_signature: countersigned,
				engineer_name: worker
					? r.signature_name_user || r.signature_name_engineer || task.username || null
					: null,
				signed_at: instant(signedAt),
			});
			signed.add(order.id);
		} else if (customer || worker) {
			p.review.push(
				key +
					" signature images retained as private attachments (check signedAt, format, completion and duplicates)",
			);
			if (customer)
				attach(key + ":customer", customer, r.signature_name_customer, order.id, at, "order");
			if (worker)
				attach(
					key + ":worker",
					worker,
					r.signature_name_user || r.signature_name_engineer,
					order.id,
					at,
					"order",
				);
		}
		if (r.signature_user && r.signature_engineer)
			attach(key + ":old", r.signature_engineer, r.signature_name_engineer, order.id, at, "order");
	});
}

export function store(p: Plan, root: string, write: boolean, created: string[]) {
	for (const [key, file] of p.files) {
		const target = inside(root, key);
		if (existsSync(target)) {
			if (hash(read(target)) !== file.digest) throw Error("destination file changed");
			continue;
		}
		if (p.existingFiles.has(key)) throw Error("destination file deleted");
		if (!write) continue;
		const bytes = read(file.path);
		if (hash(bytes) !== file.digest) throw Error("source file changed");
		mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
		writeFileSync(target, bytes, { flag: "wx", mode: 0o600 });
		created.push(target);
	}
}
export function discard(paths: string[]) {
	for (const path of paths) rmSync(path, { force: true });
}
