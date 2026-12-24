import * as v from "valibot";

import { contactChannels, sitePriorities, weekdays } from "#lib/models.ts";
import {
	hiddenInt,
	contactFields,
	optionalChoice,
	id,
	optionalText,
	optionalTime,
	text,
} from "#lib/schema.ts";

/**
 * The street address of a site, which the customer form asks for too: a new customer's first site
 * is made from it (with the customer's city and country).
 */
export const siteAddressFields = {
	address: text(m.customers_site_address_required),
	postalCode: text(m.customers_site_postal_code_required),
};

/** The fields of the site form, shared by adding and editing a site. */
const siteFields = {
	name: text(m.customers_site_name_required),
	...siteAddressFields,
	city: text(m.customers_city_required),
	country: text(m.customers_country_required),
	...contactFields,
	contactChannel: optionalChoice(contactChannels),
	preferredDay: optionalChoice(weekdays),
	slotStart: optionalTime(),
	slotEnd: optionalTime(),
	priority: v.picklist(sitePriorities, m.validation_choose_one),
	accessNotes: optionalText(500),
};

interface Slot {
	slotStart: string | null;
	slotEnd: string | null;
}

/** What's wrong with a time slot, if anything: it's both a start and a later end, or neither. */
export function slotProblem({ slotStart, slotEnd }: Slot) {
	if ((slotStart === null) !== (slotEnd === null)) return m.customers_site_slot_incomplete();
	// `HH:MM` compares as text.
	if (slotStart !== null && slotEnd !== null && slotEnd <= slotStart) {
		return m.customers_site_slot_order();
	}
	return null;
}

/** The site form for adding a site to the customer `customerId`. */
export const newSiteSchema = v.pipe(
	v.object({ customerId: id(), ...siteFields }),
	v.forward(
		v.partialCheck(
			[["slotStart"], ["slotEnd"]],
			(input) => !slotProblem(input),
			(issue) => slotProblem(issue.input as Slot) ?? "",
		),
		["slotEnd"],
	),
);

/** The site form for editing the site `id`. */
export const siteSchema = v.pipe(
	v.object({ id: id(), version: v.optional(hiddenInt()), ...siteFields }),
	v.forward(
		v.partialCheck(
			[["slotStart"], ["slotEnd"]],
			(input) => !slotProblem(input),
			(issue) => slotProblem(issue.input as Slot) ?? "",
		),
		["slotEnd"],
	),
);

export type SiteInput = v.InferOutput<v.ObjectSchema<typeof siteFields, undefined>>;
