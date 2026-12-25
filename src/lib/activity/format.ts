/**
 * How the values in the activity log's entries read: the labels of fields, and their old and new
 * values as text (`describeChanges()`), with the names of the records they refer to. The sentences
 * and the subject types (nouns, pages and per-field formats) are in `#lib/activity/subjects.ts`.
 *
 * Fields without a format of their own still show, with a label from `fieldLabels` (or made from
 * their name) and their value as stored (dates and numbers formatted).
 */
// Only types from `#lib/activity/subjects.ts`, which uses this file's types in turn.
import type { FieldFormat, SubjectType, Text } from "#lib/activity/index.ts";
import { getTimeZone, isDay } from "#lib/dates.ts";
import { formatDate, formatDateTime, formatNumber } from "#lib/i18n/index.ts";
import { modules } from "#lib/modules/manifests.ts";

/**
 * Records whose ids a field can refer to; the feed shows their names instead (see `Names`). A
 * `unit` is a unit of equipment by what it's called and its serial number ("Deur 07 (H1234567)"),
 * where an `equipment` reference shows its serial number alone.
 */
export const coreReferenceTypes = [
	"customer",
	"engineer",
	"equipment",
	"unit",
	"site",
	"location",
	"category",
] as const;
export type CoreReferenceType = (typeof coreReferenceTypes)[number];

/**
 * What a field can refer to: one of these, or a module's own subject type (a leave type), whose
 * records are shown by their latest label in the log (`#3` for one the log never named).
 */
export type ReferenceType = CoreReferenceType | (string & {});

/** The names of referenced records by type and id, e.g. `{ engineer: { "3": "Jan de Vries" } }`. */
export type Names = Partial<Record<string, Record<string, string>>>;

/**
 * The labels of the core's fields, by field name, whatever the subject (an optional module's are on
 * its subject types); a subject type's `fields` can give another (e.g. a unit's customer is its
 * "owner").
 */
const fieldLabels: Record<string, Text> = {
	code: m.activity_field_code,
	name: m.activity_field_name,
	contactName: m.activity_field_contact_name,
	email: m.activity_field_email,
	phone: m.activity_field_phone,
	city: m.activity_field_city,
	country: m.activity_field_country,
	segment: m.activity_field_segment,
	specialty: m.activity_field_specialty,
	region: m.activity_field_region,
	hourlyRate: m.activity_field_hourly_rate,
	active: m.activity_field_active,
	hiredAt: m.activity_field_hired_at,
	account: m.activity_field_account,
	serialNumber: m.activity_field_serial_number,
	model: m.activity_field_model,
	manufacturer: m.activity_field_manufacturer,
	category: m.activity_field_category,
	categoryId: m.activity_field_category,
	position: m.activity_field_position,
	status: m.activity_field_status,
	customerId: m.activity_field_customer,
	installedAt: m.activity_field_installed_at,
	warrantyUntil: m.activity_field_warranty_until,
	number: m.activity_field_number,
	equipmentId: m.activity_field_equipment,
	equipmentIds: m.activity_field_equipment,
	engineerId: m.activity_field_engineer,
	type: m.activity_field_type,
	priority: m.activity_field_priority,
	description: m.activity_field_description,
	scheduledFor: m.activity_field_scheduled_for,
	customerReference: m.orders_customer_reference,
	purchaseNumber: m.orders_purchase_number,
	planningRemarks: m.orders_planning_remarks,
	customerRemarks: m.orders_customer_remarks,
	assetNumber: m.equipment_asset_number,
	replacementMonths: m.equipment_replacement_months,
	standardHours: m.equipment_standard_hours,
	mobile: m.customers_mobile,
	remarks: m.customers_remarks,
	externalId: m.customers_external_id,
	maintenanceContract: m.customers_maintenance_contract,
	standardMinutes: m.customers_standard_minutes,
	productsWithoutTax: m.customers_products_without_tax,
	completedAt: m.activity_field_completed_at,
	signedBy: m.activity_field_signed_by,
	unsignedReason: m.activity_field_unsigned_reason,
	laborHours: m.activity_field_labor_hours,
	notes: m.activity_field_notes,
	siteId: m.activity_field_site,
	location: m.activity_field_location,
	locationId: m.activity_field_location,
	address: m.activity_field_address,
	postalCode: m.activity_field_postal_code,
	contactPhone: m.activity_field_contact_phone,
	contactEmail: m.activity_field_contact_email,
	contactChannel: m.activity_field_contact_channel,
	preferredDay: m.activity_field_preferred_day,
	slotStart: m.activity_field_slot_start,
	slotEnd: m.activity_field_slot_end,
	accessNotes: m.activity_field_access_notes,
	role: m.activity_field_role,
};

/**
 * The label a module gives a field of its records, whether or not the tenant has the module (any
 * more): its entries in the log keep reading the same.
 */
const moduleFieldLabel = (field: string) =>
	modules
		.flatMap((module) => ("subjects" in module ? Object.values<SubjectType>(module.subjects) : []))
		.find((type) => type.fields?.[field]?.label)?.fields?.[field]?.label ?? null;

/** A field's label: "engineer" for `engineerId`, "scheduled for" for `scheduledFor`. */
export function fieldLabel(field: string, format?: FieldFormat) {
	const known =
		format?.label ??
		(Object.hasOwn(fieldLabels, field) ? fieldLabels[field] : moduleFieldLabel(field));
	if (known) return known();
	return field
		.replace(/Ids?$/, "")
		.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
		.replaceAll("_", " ")
		.trim();
}

/** A moment as logged (`Temporal.Instant`'s and `Date`'s JSON), e.g. `2026-10-12T07:30:00Z`. */
const isoMoment = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** An id as text, as `Names` has them. */
const idText = (value: unknown) =>
	typeof value === "object" ? JSON.stringify(value) : String(value as string | number);

/** Shows a value of a field as logged: "—" for nothing, names for references (see `Names`). */
export function formatValue(value: unknown, format: FieldFormat = {}, names: Names = {}): string {
	if (value === null || value === undefined || value === "") return "—";
	if (Array.isArray(value)) {
		return value.length ? value.map((item) => formatValue(item, format, names)).join(", ") : "—";
	}
	if (format.ref) return names[format.ref]?.[idText(value)] ?? `#${idText(value)}`;
	if (format.format) return format.format(value);
	if (typeof value === "boolean") return value ? m.activity_value_yes() : m.activity_value_no();
	if (typeof value === "number") return formatNumber(value);
	if (typeof value === "string" && isDay(value)) return formatDate(Temporal.PlainDate.from(value));
	if (typeof value === "string" && isoMoment.test(value)) {
		const moment = Temporal.Instant.from(value);
		// Logged before days were days, a day was a moment at midnight: shown as the day still.
		const time = moment.toZonedDateTimeISO(getTimeZone()).toPlainTime();
		return time.equals(Temporal.PlainTime.from("00:00"))
			? formatDate(moment)
			: formatDateTime(moment);
	}
	const text = typeof value === "string" ? value : JSON.stringify(value);
	return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

export interface Change {
	field: string;
	before: string;
	after: string;
	/**
	 * For a list of records (`FieldFormat.set`), what changed in it, shown instead of before and
	 * after, e.g. "added Deur 07, Deur 08; removed Deur 03".
	 */
	summary?: string;
}

/** A list of records' change: the ones added and removed, by name, or that they moved. */
function setChange(before: unknown, after: unknown, format: FieldFormat, names: Names) {
	const [was, is] = [before, after].map((value) => (Array.isArray(value) ? value : []));
	const key = (value: unknown) => idText(value);
	/** Those of `values` that `others` lack, each of the others counting once: two may be alike. */
	const missing = (values: unknown[], others: unknown[]) => {
		const left = others.map(key);
		return values.filter((value) => {
			const at = left.indexOf(key(value));
			if (at >= 0) left.splice(at, 1);
			return at < 0;
		});
	};
	const [added, removed] = [missing(is, was), missing(was, is)];
	const named = (values: unknown[]) => values.map((value) => formatValue(value, format, names));
	const parts = [
		...(added.length ? [m.activity_set_added({ names: named(added).join(", ") })] : []),
		...(removed.length ? [m.activity_set_removed({ names: named(removed).join(", ") })] : []),
	];
	return parts.length ? parts.join("; ") : m.activity_set_reordered();
}

/** An update's changes (`{ field: [before, after] }`) as text, in the order they were logged. */
export function describeChanges(
	changes: Record<string, [unknown, unknown]> | null | undefined,
	type?: SubjectType,
	names: Names = {},
): Change[] {
	return Object.entries(changes ?? {}).map(([field, [before, after]]) => {
		const format = type?.fields?.[field];
		return {
			field: fieldLabel(field, format),
			before: formatValue(before, format, names),
			after: formatValue(after, format, names),
			...(format?.set ? { summary: setChange(before, after, format, names) } : {}),
		};
	});
}

/** The ids each field of `changes` refers to, by type, to look up their names. */
export function referencedIds(
	changes: Record<string, [unknown, unknown]> | null | undefined,
	type: SubjectType | undefined,
	into: Map<ReferenceType, Set<string>> = new Map(),
) {
	for (const [field, values] of Object.entries(changes ?? {})) {
		const ref = type?.fields?.[field]?.ref;
		if (!ref) continue;
		const ids = into.get(ref) ?? new Set<string>();
		for (const value of values.flat()) {
			if (value !== null && value !== undefined && value !== "") ids.add(idText(value));
		}
		into.set(ref, ids);
	}
	return into;
}
