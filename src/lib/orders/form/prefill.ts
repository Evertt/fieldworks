/**
 * What a new order's form starts with when it's opened from a record: a customer's page links to it
 * with `?customer=<code>`, a unit's with `?unit=<serial number>`, which knows its customer and site too.
 */
export interface OrderPrefill {
	customerId: string;
	/** The site, if the record says which; else the form asks. */
	siteId: string;
	unitIds: number[];
}

/** The one an address asks for, of the tenant's records; none for one it doesn't have. */
export function orderPrefill(
	params: Pick<URLSearchParams, "get">,
	{
		customers,
		equipments,
	}: {
		customers: readonly { id: number; code: string }[];
		equipments: readonly {
			id: number;
			customerId: number;
			serialNumber: string;
			site: { id: number };
		}[];
	},
): OrderPrefill | undefined {
	const serial = params.get("unit");
	const unit = serial ? equipments.find((each) => each.serialNumber === serial) : undefined;
	if (unit) {
		return {
			customerId: String(unit.customerId),
			siteId: String(unit.site.id),
			unitIds: [unit.id],
		};
	}
	const code = params.get("customer");
	const customer = code ? customers.find((each) => each.code === code) : undefined;
	return customer && { customerId: String(customer.id), siteId: "", unitIds: [] };
}
