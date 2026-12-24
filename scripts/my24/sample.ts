/** Deterministic, synthetic exporter output. No connection to Django or a source database. */
import { closeSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { Temporal } from "temporal-polyfill";

import type { Table } from "./source.ts";
import tables from "./tables.json" with { type: "json" };

type Fields = Record<string, string | number | boolean | null | undefined>;
const zone = "Europe/Amsterdam";
const created = "2022-10-25 13:15:00+00";
const png = "proof.png";
const pdf = "manual.pdf";

function media(folder: string) {
	const root = join(folder, "files");
	mkdirSync(root);
	writeFileSync(
		join(root, png),
		Buffer.from(
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvqeAAAAABJRU5ErkJggg==",
			"base64",
		),
	);
	const stream = "BT /F1 14 Tf 40 720 Td (Synthetic maintenance record) Tj ET\n";
	let body = "%PDF-1.4\n";
	const offsets = ["0000000000 65535 f "];
	for (const item of [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
		"<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream",
	]) {
		const id = offsets.length;
		offsets.push(String(body.length).padStart(10, "0") + " 00000 n ");
		body += id + " 0 obj\n" + item + "\nendobj\n";
	}
	writeFileSync(
		join(root, pdf),
		body +
			"xref\n0 6\n" +
			offsets.join("\n") +
			"\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
			body.length +
			"\n%%EOF\n",
	);
}

export function sample(folder: string, size = 20000, seed = 2401) {
	if (!Number.isSafeInteger(size) || size < 100 || size > 1000000 || !Number.isSafeInteger(seed))
		throw Error("Choose 100–1000000 orders and a whole seed");
	const pick = (count: number) =>
		1 + Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * count);
	mkdirSync(folder, { mode: 0o700 });
	media(folder);
	const names = Object.keys(tables) as Table[];
	const counts = {} as Record<Table, number>;
	const streams = new Map(
		names.map((t) => {
			counts[t] = 0;
			const columns = tables[t].split(" ");
			if (t === "partner_partner") columns.push("peer_name");
			return [t, { fd: openSync(join(folder, t + ".ndjson"), "wx"), columns, buffer: "" }] as [
				Table,
				{ fd: number; columns: string[]; buffer: string },
			];
		}),
	);
	function add(table: Table, fields: Fields) {
		const file = streams.get(table)!;
		const id = ++counts[table];
		const row: Fields = { id: String(id) };
		for (const key of file.columns) {
			const value = fields[key] ?? (key.endsWith("_currency") ? "EUR" : null);
			row[key] = value === null ? null : String(value);
		}
		for (const key of Object.keys(fields))
			if (!Object.hasOwn(row, key)) throw Error(table + " unknown column " + key);
		file.buffer += JSON.stringify(row) + "\n";
		if (file.buffer.length >= 65536) {
			writeFileSync(file.fd, file.buffer);
			file.buffer = "";
		}
		return id;
	}
	const customers = Math.min(400, Math.max(25, Math.ceil(size / 50)));
	const rooms = Math.ceil(customers * 2.75);
	const units = customers * 15;
	const parts = customers * 2;
	const code = (id: number) => "LAB-" + String(id).padStart(5, "0");
	const address = (i: number) => ({
		name: "Proefbedrijf " + (i % 83) + " – Élan",
		address: "Testkade " + i,
		postal: "1200 XX",
		city: ["Proefdam", "Oefenveen", "Simulatiestad"][i % 3],
		country_code: "NL",
		email: "office" + i + "@example.invalid",
		created,
	});
	const owner = (i: number) =>
		i <= 3 ? { branch_id: i } : { customer_id: ((i - 4) % customers) + 1 };
	try {
		for (let i = 1; i <= 3; i++) add("company_branch", { ...address(i), name: "Oefendepot " + i });
		for (let i = 1; i <= customers; i++) {
			add("customer_customer", {
				...address(i),
				customer_id: code(i),
				remarks: i % 3 ? "" : "Café  ",
				contact: i % 11 ? "Contact " + i : null,
				standard_hours_hour: 1,
				standard_hours_minute: 30,
				products_without_tax: false,
			});
			const contract_id = add("customer_maintenancecontract", { customer_id: i });
			add("customer_maintenanceequipment", {
				contract_id,
				tariff: "59.25",
				times_per_year: 1 + (i % 3),
			});
		}
		for (const year of [2023, 2024, 2025, 2026])
			add("company_budget", { year, amount: "950000.00" });
		for (let i = 1; i <= 5; i++)
			add("partner_partner", { partner_id: 500 + i, peer_name: "Demo partner " + i });
		for (const table of [
			"user_engineer",
			"user_studentuser",
			"user_salesuser",
			"user_employeeuser",
			"user_customeruser",
			"user_planninguser",
		] as const) {
			for (let i = 1; i <= 25; i++) {
				const user_id = add("auth_user", {
					email: table + i + "@example.invalid",
					first_name: "Renée",
					last_name: "Oefen" + (i % 13),
					date_joined: created,
					is_active: i !== 25,
					is_superuser: false,
				});
				add(
					table,
					table === "user_customeruser"
						? { user_id, customer_id: i }
						: {
								user_id,
								contract_hours_week: table === "user_studentuser" ? "16.00" : "37.50",
								...(table === "user_employeeuser" ? { branch_id: (i % 3) + 1 } : {}),
							},
				);
			}
		}
		for (let i = 1; i <= customers; i++)
			add("equipment_building", { ...owner(i + 3), name: "Gebouw " + i });
		for (let i = 1; i <= rooms; i++) {
			const o = owner(i);
			add("equipment_location", {
				...o,
				building_id: o.customer_id ?? null,
				name: i % 3 ? "Hal A" : "Hal B  ",
			});
			if (i % 20 === 1)
				add("equipment_locationdocument", { location_id: i, name: "Plan", file: pdf, created });
		}
		for (let i = 1; i <= units; i++) {
			const location_id = ((i - 1) % rooms) + 1;
			add("equipment_equipment", {
				...owner(location_id),
				location_id,
				name: "Hefdeur " + (i % 40),
				type: i % 5 ? "technical" : "facility",
				identifier: "EQ-" + i,
				brand: "Fictief",
				serialnumber: i % 211 ? "S-" + i + "  " : null,
				installation_date: i % 101 ? "2020-03-01" : null,
				default_replace_months: 96,
				price: "495.95",
				created,
			});
			if (i % 4 === 1)
				add("equipment_equipmentstate", {
					equipment_id: i,
					source: "",
					created,
					replace_months: 48,
				});
			if (i % 15 === 1)
				add("equipment_equipmentdocument", {
					equipment_id: i,
					name: "Handleiding",
					file: pdf,
					created,
				});
		}
		for (let i = 1; i <= 20; i++)
			add("inventory_supplier", {
				name: "Depot Één " + (i % 18),
				identifier: "SUP-" + i,
				country_code: "NL",
			});
		for (let i = 1; i <= 26; i++)
			add("inventory_stocklocation", {
				name: i === 1 ? "Magazijn" : "Bus " + (i - 1),
				identifier: "BIN-" + i,
			});
		for (let i = 1; i <= parts; i++) {
			add("inventory_material", {
				name: "Testlager " + i,
				identifier: "PART-" + i,
				unit: "pcs",
				price_purchase: "6.42",
				price_selling: "10.00",
				supplier_relation_id: (i % 20) + 1,
			});
			for (let j = 1; j <= 26; j++)
				add("inventory_stocklocationinventory", {
					location_id: j,
					material_id: i,
					amount: j === 1 ? pick(300) : pick(9) - 1,
				});
		}
		for (let i = 1; i <= Math.ceil(size / 20); i++) {
			const purchase_order_id = add("inventory_purchaseorder", {
				purchase_order_id: "PO-LAB-" + i,
				supplier_id: (i % 20) + 1,
				created,
			});
			add("inventory_purchaseorderstatus", {
				purchase_order_id,
				status: i % 5 ? "Ontvangen" : "Besteld",
				created,
			});
			for (let j = 0; j < 2; j++) {
				const material_id = ((i + 20 * j - 1) % parts) + 1;
				const purchase_order_material_id = add("inventory_purchaseordermaterial", {
					purchase_order_id,
					material_id,
					amount: 20,
				});
				add("inventory_purchaseorderentry", {
					purchase_order_id,
					purchase_order_material_id,
					amount: i % 5 ? 20 : 5,
					entry_date: "2022-10-28",
				});
			}
		}
		const labels = ["Binnengekomen", "Onder handen", "Klaar voor controle", "Niet akkoord"];
		labels.forEach((statuscode, i) => {
			const statuscode_id = add("statuscode_statuscode", {
				code_type: "order",
				statuscode,
				start_order: i === 1,
				end_order: i === 2,
			});
			add("statuscode_statuscoderole", {
				statuscode_id,
				code_type: "order",
				settings_key: [
					"order_new_status",
					"order_started_status",
					"order_finished_status",
					"order_rejected_status",
				][i],
			});
			add("statuscode_action", {
				statuscode_id,
				name: "Reminder " + i,
				type: "email",
				sequence: 1,
				address: "robot@example.invalid",
				json_conditions: "[]",
				querymode: "and",
			});
		});
		const origin = Temporal.PlainDate.from("2023-01-01");
		const date = (n: number) => origin.add({ days: n % 1461 });
		const clock = (hour: number) => String(hour).padStart(2, "0") + ":00:00";
		let trip = 0;
		for (let i = 1; i <= size; i++) {
			const batch = Math.floor((i - 1) / 10);
			const slot = (i - 1) % 10;
			const day = date(Math.floor((batch * 1461) / Math.ceil(size / 10)));
			const night = i % 173 === 0 || i % 431 === 0;
			const hour = night ? 23 : 7 + slot;
			const start = day.toZonedDateTime({ timeZone: zone, plainTime: clock(hour) });
			const end = start.add({ hours: 1 });
			const stamp = start.toInstant().toString();
			const finish = end.toInstant().toString();
			const dayText = day.toString();
			const equipment_id = pick(units);
			const o = owner(((equipment_id - 1) % rooms) + 1);
			const customer = o.customer_id;
			const mode = batch < Math.floor((size / 10) * 0.96) ? 0 : slot < 5 ? 1 : slot - 3;
			const completed = mode === 0;
			const underway = mode === 2;
			const assigned = completed || underway || mode === 1;
			const rejected = mode === 4;
			const material_id = pick(parts);
			let quotation_id = null;
			if (customer && i % 8 === 0) {
				const accepted = completed && i % 24 !== 0;
				const q = add("quotation_quotation", {
					quotation_id: "Q-LAB-" + i,
					customer_relation_id: customer,
					customer_id: code(customer),
					quotation_name: "Proefbedrijf " + customer,
					name: "Montage " + i,
					preliminary: false,
					accepted,
					quotation_expire_days: 30,
					definitive_date: dayText,
					total: "100.00",
					vat: "21.00",
					created: stamp,
				});
				add("quotation_quotationline", {
					quotation_id: q,
					amount: "2",
					material_id,
					material_name: "Lager",
					price: "10.00",
					total: "20.00",
					vat: "4.20",
					vat_type: "21.0",
				});
				add("quotation_quotationline", {
					quotation_id: q,
					amount: "1",
					cost_type: "work_hours",
					price: "80.00",
					total: "80.00",
					vat: "16.80",
					vat_type: "21.0",
				});
				add("quotation_offer", { quotation_id: q, is_sent: true });
				if (accepted) quotation_id = q;
			}
			const office = address(customer ?? o.branch_id!);
			const order_id = add("order_order", {
				order_id: "JOB-" + String(i).padStart(6, "0"),
				quotation_id,
				customer_relation_id: customer ?? null,
				branch_id: o.branch_id ?? null,
				customer_id: customer ? code(customer) : null,
				order_name: office.name,
				order_address: office.address,
				order_postal: office.postal,
				order_city: office.city,
				order_country_code: "NL",
				description: i % 71 ? "Controle nummer " + i : "Café – inspectie\n  ",
				order_type: ["repair", "installation", "inspection", "maintenance"][i % 4],
				start_date: dayText,
				start_time: clock(hour),
				end_date: end.toPlainDate().toString(),
				end_time: clock(end.hour),
				created:
					i === 1
						? "2022-10-30T02:30:00+02:00"
						: i === 2
							? "2022-10-30T02:30:00+01:00"
							: start.subtract({ days: 1 }).toInstant().toString(),
				customer_order_accepted: mode !== 5,
				customer_reference: "",
				external_identifier: "REF-" + i,
				workorder_location: completed && i % 40 === 1 ? pdf : "",
				...(i % 200 === 0 ? { org_member_id: 501, org_order_pk: i } : {}),
			});
			if (customer && completed && i % 5 === 0) {
				const invoice_id = add("invoice_invoice", {
					order_id,
					invoice_id: "BILL-LAB-" + i,
					term_of_payment_days: 30,
					vat_type: "21.00",
					vat: "16.80",
					total: "80.00",
					preliminary: true,
					created: finish,
				});
				add("invoice_invoiceline", {
					invoice_id,
					description: "Montage",
					amount: "1.00",
					price: "80.00",
					vat_type: "21.00",
					vat: "16.80",
					total: "80.00",
				});
			}
			const event = (n: number, at: string, assignedorder_id = 0) =>
				add("order_status", {
					order_id,
					assignedorder_id,
					statuscode_id: n,
					status: labels[n - 1],
					created: at,
				});
			event(1, stamp);
			if (rejected) event(4, stamp);
			const location_id = 1 + (batch % 26);
			const amount = i % 131 ? pick(3) : 0;
			add("order_orderline", {
				order_id,
				material_relation_id: material_id,
				location_relation_inventory_id: location_id,
				amount,
				equipment_id: i % 7 ? equipment_id : null,
				product: "Lager",
				price_selling: "10.00",
				mutation_simple_id: i,
			});
			if (!assigned) continue;
			const worker = (batch % 24) + 1;
			const removed = i % 197 === 0;
			const username = removed ? "Voormalige monteur" : "Renée " + worker;
			const assigned_order_id = add("mobile_assignedorder", {
				order_id,
				username,
				engineer_id: removed ? null : worker,
				started: mode === 1 ? null : stamp,
				ended: completed ? finish : null,
			});
			if (slot === 0 && batch % 4 === 0) {
				trip = add("mobile_trip", {
					description: "Ronde " + batch,
					required_users: 2,
					start_date: dayText,
					end_date: dayText,
					start_location_from_first_order: true,
					start_datetime_from_first_order: true,
					end_location_from_last_order: true,
					end_datetime_from_last_order: true,
				});
				for (const user_id of [worker, 25 + worker])
					add("mobile_usertripavailability", {
						trip_id: trip,
						user_id,
						is_accepted: user_id === worker,
					});
			}
			if (slot < 3 && batch % 4 === 0) add("mobile_triporder", { trip_id: trip, order_id });
			if (mode === 1) continue;
			event(2, stamp, assigned_order_id);
			if (!completed) continue;
			event(3, finish, assigned_order_id);
			add("mobile_assignedorderactivity", {
				assigned_order_id,
				user_id: removed ? null : worker,
				username,
				activity_date: dayText,
				work_start: clock(hour),
				work_end: clock(end.hour),
				work_duration: "3600.000000",
				actual_work_duration: "3600",
				extra_work_duration: i % 20 ? null : "900",
				work_correction: i % 37 ? null : "-300",
				distance_to: 10,
				distance_back: 9,
				travel_to: "00:15:00",
				travel_back: "00:10:00",
				created: finish,
			});
			add("mobile_assignedordermaterial", {
				assigned_order_id,
				location_id,
				material_id,
				amount,
				mutation_simple_id: i,
				is_extra: false,
			});
			add("mobile_assignedorderworkorder", {
				assigned_order_id,
				description_work: "Controle voltooid " + i,
				signature_customer: i % 100 === 1 ? png : null,
				signature_name_customer: i % 100 === 1 ? "Proefpersoon" : null,
			});
			if (i % 10 === 1)
				add("mobile_assignedorderdocument", {
					assigned_order_id,
					name: "Foto",
					document: png,
					is_checklist_photo: false,
					created: finish,
				});
			if (i % 12 === 1)
				add("order_orderdocument", { order_id, name: "Rapport", file: pdf, created: finish });
		}
		add("workforce_project", { name: "Werkplaats" });
		add("workforce_leavetype", { name: "Vakantie", counts_as_leave: true });
		for (let i = 1; i <= Math.ceil(size / 2); i++) {
			const start_date = date(Math.floor(i / 48) * 7).toString();
			const user_id = 1 + ((i - 1) % 48);
			add("workforce_userworkhours", {
				project_id: 1,
				user_id,
				start_date,
				work_start: "17:00:00",
				work_end: "18:30:00",
				distance_to: 0,
				distance_back: 0,
				description: "Onderhoud",
			});
			if (i % 13 === 1) {
				const monday = origin.add({ days: 1 + (Math.floor(i / 48) % 208) * 7 });
				const credit = monday.year === 2026 ? (user_id <= 25 ? 450 : 192) : 480;
				add("workforce_userleavehours", {
					user_id,
					start_date: monday.toString(),
					end_date: monday.toString(),
					total_hours: Math.floor(credit / 60),
					total_minutes: credit % 60,
					duration: String(credit * 60),
					leave_type_id: 1,
					is_sick: false,
					is_accepted: i % 3 !== 0,
					is_rejected: false,
				});
			}
			if (i % 47 === 1)
				add("workforce_usersickleave", {
					user_id,
					start_date,
					end_date: date(Math.floor(i / 48) * 7 + 1).toString(),
					created_is_confirmed: true,
				});
		}
	} finally {
		for (const f of streams.values()) {
			writeFileSync(f.fd, f.buffer);
			closeSync(f.fd);
		}
	}
	for (const table of names) if (!counts[table]) throw Error("Missing sample for " + table);
	writeFileSync(
		join(folder, "manifest.json"),
		JSON.stringify(
			{ version: 1, member: "901", schema: "synthetic", year: 2026, zone, counts },
			null,
			2,
		),
	);
	return counts;
}

if (import.meta.main) {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: { orders: { type: "string" }, seed: { type: "string" } },
	});
	if (positionals.length !== 1)
		throw Error("Usage: node scripts/my24/sample.ts <new-folder> [--orders 20000] [--seed 2401]");
	console.log(sample(positionals[0], Number(values.orders ?? 20000), Number(values.seed ?? 2401)));
}
