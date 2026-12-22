/**
 * An order read from a customer's email: the draft the planner checks before it becomes a trip.
 * Every field may be missing (`null`): what the email doesn't say stays missing, shown as such, for
 * the planner to fill in, never guessed. Claude reads the email when there's a key
 * (`server/intake.ts`); else, and when it fails, `readWithRules()` reads the plain patterns.
 */
import { type PalletCondition, palletConditions } from "./model.ts";

export interface OrderDraft {
	/** The customer, as one of the tenant's customers' names when the email names one. */
	customer: string | null;
	reference: string | null;
	pallets: number | null;
	condition: PalletCondition | null;
	pickupName: string | null;
	pickupAddress: string | null;
	/** `YYYY-MM-DD`. */
	pickupDate: string | null;
	/** `HH:MM`. */
	pickupTime: string | null;
	deliveryName: string | null;
	deliveryAddress: string | null;
	deliveryDate: string | null;
	deliveryTime: string | null;
	notes: string | null;
}

export const draftFields = [
	"customer",
	"reference",
	"pallets",
	"condition",
	"pickupName",
	"pickupAddress",
	"pickupDate",
	"pickupTime",
	"deliveryName",
	"deliveryAddress",
	"deliveryDate",
	"deliveryTime",
	"notes",
] as const satisfies readonly (keyof OrderDraft)[];

const nullable = (type: string, extra: object = {}) => ({ type: [type, "null"], ...extra });

/** The draft's JSON schema, for the model's structured output. */
export const draftSchema = {
	type: "object",
	properties: {
		customer: nullable("string"),
		reference: nullable("string"),
		pallets: nullable("integer"),
		condition: { anyOf: [{ type: "string", enum: [...palletConditions] }, { type: "null" }] },
		pickupName: nullable("string"),
		pickupAddress: nullable("string"),
		pickupDate: nullable("string"),
		pickupTime: nullable("string"),
		deliveryName: nullable("string"),
		deliveryAddress: nullable("string"),
		deliveryDate: nullable("string"),
		deliveryTime: nullable("string"),
		notes: nullable("string"),
	},
	required: [...draftFields],
	additionalProperties: false,
} as const;

export const emptyDraft = (): OrderDraft => ({
	customer: null,
	reference: null,
	pallets: null,
	condition: null,
	pickupName: null,
	pickupAddress: null,
	pickupDate: null,
	pickupTime: null,
	deliveryName: null,
	deliveryAddress: null,
	deliveryDate: null,
	deliveryTime: null,
	notes: null,
});

const time = (hours: string, minutes: string) => `${hours.padStart(2, "0")}:${minutes}`;

/** The customer of `customers` the email names, or whose name its sender's domain is. */
function customerIn(text: string, customers: readonly string[]) {
	const lower = text.toLowerCase();
	const squashed = lower.replace(/[^a-z0-9@.]/g, "");
	// The sender first: an email names its delivery address's company too.
	return (
		customers.find((name) => {
			const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
			return key.length > 3 && squashed.includes(`@${key}`);
		}) ??
		customers.find((name) => lower.includes(name.toLowerCase())) ??
		null
	);
}

/** A place written "Name, Street 4, City": its name and the rest as its address. */
function place(text: string | undefined) {
	if (!text) return { name: null, address: null };
	const parts = text
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);
	if (parts.length === 1) return { name: parts[0], address: null };
	const city = parts.at(-1)!;
	const name = parts[0].replace(/^(ons|onze|our)\s+/i, "");
	return { name: `${name} ${city}`, address: parts.slice(1).join(", ") };
}

/**
 * The draft the plain patterns give: pallets, a reference, the pickup and delivery places, a time
 * after "vanaf"/"om", and "vandaag"/"morgen" for the day `today`. Only what's written; the rest
 * stays `null`.
 */
export function readWithRules(
	text: string,
	customers: readonly string[],
	today: Temporal.PlainDate,
): OrderDraft {
	const draft = emptyDraft();
	draft.customer = customerIn(text, customers);
	const pallets = /(\d{1,3})\s*(?:pallets?|pallet places|palletplaatsen)/i.exec(text);
	if (pallets) draft.pallets = Number(pallets[1]);
	const reference = /\b((?:PO|REF|ORD)[- ]?\d{3,})/i.exec(text);
	if (reference) draft.reference = reference[1].toUpperCase().replace(" ", "-");

	const pickup =
		/ophalen (?:bij|in|op)\s+([^.\n]+)/i.exec(text) ??
		/pick ?up (?:at|from)\s+([^.\n]+)/i.exec(text);
	const pickupPlace = place(pickup?.[1]);
	draft.pickupName = pickupPlace.name;
	draft.pickupAddress = pickupPlace.address;
	const delivery =
		/leveren (?:bij|in|op|aan)\s+([^.\n]+)/i.exec(text) ??
		/deliver (?:to|at)\s+([^.\n]+)/i.exec(text);
	const deliveryPlace = place(delivery?.[1]);
	draft.deliveryName = deliveryPlace.name;
	draft.deliveryAddress = deliveryPlace.address;

	const loadTime =
		/(?:laden|ophalen|loading|pick ?up)[^.\n]*?(?:vanaf|om|from|at)\s+(\d{1,2})[:.](\d{2})/i.exec(
			text,
		);
	if (loadTime) draft.pickupTime = time(loadTime[1], loadTime[2]);
	const deliverTime =
		/(?:leveren|lossen|deliver)[^.\n]*?(?:voor|om|vóór|before|at)\s+(\d{1,2})[:.](\d{2})/i.exec(
			text,
		);
	if (deliverTime) draft.deliveryTime = time(deliverTime[1], deliverTime[2]);

	const day = /\bmorgen\b|\btomorrow\b/i.test(text)
		? today.add({ days: 1 })
		: /\bvandaag\b|\btoday\b/i.test(text)
			? today
			: null;
	if (day) {
		draft.pickupDate = day.toString();
		if (draft.deliveryName) draft.deliveryDate = day.toString();
	}
	if (/diepvries|frozen/i.test(text)) draft.condition = "frozen";
	else if (/gekoeld|koel|chilled/i.test(text)) draft.condition = "chilled";
	return draft;
}

/** The draft's fields that are still missing. */
export const missingFields = (draft: OrderDraft) =>
	draftFields.filter(
		(field) => field !== "notes" && field !== "condition" && draft[field] === null,
	);

/** The example email the intake page starts with (the handbook's, Figuur 2). */
export const exampleEmail = `Van: planning@hendrixfoods.nl
Onderwerp: Transportopdracht PO-88412

Goedemorgen AMEX,

Graag morgen 18 pallets ophalen bij ons DC, Industrieweg 4, Veghel. Laden vanaf 08:30.
Leveren bij Albert Heijn DC, Zwolle. Referentie PO-88412.

Met vriendelijke groet,
Sanne Hendrix`;
