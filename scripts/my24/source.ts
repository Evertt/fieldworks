import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { Temporal } from "temporal-polyfill";

import { MAX_QUANTITY, MAX_UNIT_PRICE } from "../../src/lib/amounts.ts";
import tables from "./tables.json" with { type: "json" };

export type Table = keyof typeof tables;
export type Row = Record<string, string>;
export function required(value: string, field: string) {
	if (!value?.trim()) throw Error("missing " + field);
	return value;
}
export function flag(value: string) {
	if (!value || value === "false") return 0;
	if (value === "true") return 1;
	throw Error("expected PostgreSQL boolean");
}

// Convert decimal text as a rational before touching floating point. Never truncate.
export function scaled(value: string, multiplier = 1, divisor = 1) {
	const match = /^(-?\d+)(?:\.(\d+))?$/.exec(value || "0");
	if (!match) throw Error("invalid decimal");
	const digits = match[2] ?? "";
	const n = BigInt(match[1] + digits) * BigInt(multiplier);
	const d = 10n ** BigInt(digits.length) * BigInt(divisor);
	if (n % d || !Number.isSafeInteger(Number(n / d)))
		throw Error("value not representable at target precision");
	return Number(n / d);
}
export const minutes = (seconds: string) => scaled(seconds, 1, 60);
export function money(row: Row, key: string) {
	if (row[key + "_currency"] && row[key + "_currency"] !== "EUR") throw Error("non-EUR " + key);
	return scaled(row[key], 100);
}
/** How much of something a line is about, in hundredths, no more than a line can count. */
export function hundredths(value: string) {
	const n = scaled(value, 100);
	if (Math.abs(n) > MAX_QUANTITY * 100) throw Error("quantity too large");
	return n;
}
/** What one of something costs, in cents, no more than a line can count. */
export function unitPrice(row: Row, key: string) {
	const n = money(row, key);
	if (Math.abs(n) > MAX_UNIT_PRICE) throw Error("unit price too large");
	return n;
}
export function day(date: string) {
	if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw Error("expected ISO day");
	return Temporal.PlainDate.from(date).toString();
}
export function clock(time: string) {
	if (!time) return null;
	if (!/^\d\d:\d\d(?::00(?:\.0+)?)?$/.test(time)) throw Error("expected whole-minute clock");
	return Temporal.PlainTime.from(time).toString({ smallestUnit: "minute" });
}
/** A planned time to the minute. Old apps stored the seconds of the moment something was planned. */
export const minute = (time: string) => (time ? time.slice(0, 5) : time);
export function elapsed(start: string, end: string) {
	const a = clock(start),
		b = clock(end);
	if (!a && !b) return 0;
	if (!a || !b) throw Error("incomplete clock pair");
	return (Temporal.PlainTime.from(a).until(b).total("minutes") + 1440) % 1440;
}
export const travel = (time: string) => (time ? elapsed("00:00", time) : 0);
export function instant(stamp: string) {
	return Math.floor(
		Temporal.Instant.from(required(stamp, "offset timestamp")).epochMilliseconds / 1000,
	);
}
export function local(date: string, time: string, zone: string) {
	if (!date && !time) return null;
	const at = Temporal.PlainDate.from(day(date)).toPlainDateTime(clock(time) ?? "00:00");
	return at.toZonedDateTime(zone, { disambiguation: "reject" }).epochMilliseconds / 1000;
}
export function readSource(folder: string) {
	const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8")) as {
		version: number;
		member: string;
		schema: string;
		year: number;
		zone: string;
		/** The day of the snapshot in that zone: what was planned before it is past. */
		day?: string;
		counts: Record<Table, number>;
		signedAt?: Record<string, string>;
		/** The files the exporter found no copy of in the media folder. */
		missing?: string[];
	};
	if (
		manifest.version !== 1 ||
		!/^[1-9]\d*$/.test(manifest.member) ||
		typeof manifest.schema !== "string" ||
		!/^[a-zA-Z_][a-zA-Z_0-9-]*$/.test(manifest.schema) ||
		!manifest.counts ||
		typeof manifest.member !== "string" ||
		!Number.isInteger(manifest.year) ||
		manifest.year < 1900 ||
		manifest.year > 9999
	)
		throw Error("invalid tenant manifest");
	new Intl.DateTimeFormat("en", { timeZone: required(manifest.zone, "zone") });
	const data = {} as Record<Table, Row[]>;
	for (const file of readdirSync(folder))
		if (file.endsWith(".ndjson") && !Object.hasOwn(tables, file.slice(0, -7)))
			throw Error("unexpected table file " + file);
	const errors: string[] = [];
	const legacy = ["invoice_invoice", "invoice_invoiceline"].every(
		(t) => !Object.hasOwn(manifest.counts, t) && !existsSync(join(folder, t + ".ndjson")),
	);
	for (const table of Object.keys(tables) as Table[]) {
		const ids = new Set<string>();
		const allowed = new Set([
			"id",
			...tables[table].split(" "),
			...(table === "partner_partner" ? ["peer_name"] : []),
		]);
		const rows: Row[] = (data[table] = []);
		const path = join(folder, table + ".ndjson");
		if (legacy && table.startsWith("invoice_")) continue;
		let contents: string;
		try {
			contents = readFileSync(path, "utf8");
		} catch {
			errors.push(table + ": missing file");
			continue;
		}
		for (const [index, line] of contents.split("\n").entries()) {
			if (!line.trim()) continue;
			try {
				const raw: unknown = JSON.parse(line);
				if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error();
				const row: Row = {};
				for (const [key, value] of Object.entries(raw)) {
					if (
						!allowed.has(key) ||
						!(
							value === null ||
							typeof value === "string" ||
							typeof value === "boolean" ||
							Number.isSafeInteger(value)
						) ||
						String(value).includes("\0")
					)
						throw Error();
					row[key] = value == null ? "" : String(value);
				}
				if (!/^[1-9]\d*$/.test(row.id) || ids.has(row.id)) throw Error();
				ids.add(row.id);
				rows.push(row);
			} catch {
				errors.push(`${table}:${index + 1} invalid row, field or duplicate id`);
			}
		}
		if (rows.length !== manifest.counts[table]) errors.push(table + ": count mismatch");
		rows.sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));
	}
	const reports = new Set(data.mobile_assignedorderworkorder?.map((r) => r.id));
	for (const [key, stamp] of Object.entries(manifest.signedAt ?? {})) {
		if (!reports.has(key) || typeof stamp !== "string") throw Error("unknown signature reference");
		instant(stamp);
	}
	if (errors.length) throw Error(errors.join("\n"));
	return { manifest, data, folder };
}
export type Source = ReturnType<typeof readSource>;
export function group(rows: Row[], field: string) {
	return Map.groupBy(rows, (row) => row[field]);
}
export function lookup<T>(map: Map<string, T>, id: string, kind: string) {
	const found = map.get(id);
	if (found === undefined) throw Error("unresolved " + kind + " " + id);
	return found;
}
