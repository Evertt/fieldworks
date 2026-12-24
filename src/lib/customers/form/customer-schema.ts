import * as v from "valibot";

import { customerSegments } from "#lib/models.ts";
import {
	contactFields,
	optionalNumber,
	optionalText,
	wholeIn,
	omittableText,
	email,
	phone,
	text,
} from "#lib/schema.ts";

/** The fields of the customer form, shared by creating and editing a customer. */
export const customerFields = {
	managerId: v.optional(optionalText(200)),
	name: text(m.customers_name_required),
	segment: v.picklist(customerSegments, m.customers_segment_required),
	contactName: text(m.customers_contact_required),
	email: email(),
	phone: phone(),
	mobile: v.optional(contactFields.contactPhone, ""),
	remarks: omittableText(4000),
	externalId: omittableText(100),
	maintenanceContract: omittableText(4000),
	standardMinutes: optionalNumber(wholeIn({ max: 1000000 })),
	productsWithoutTax: v.optional(v.boolean(), false),
	city: text(m.customers_city_required),
	country: text(m.customers_country_required),
};
