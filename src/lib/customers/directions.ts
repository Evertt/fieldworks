/**
 * The way to a site: a link that a phone opens in its maps app, with the address as the
 * destination. None for a site without an address of its own.
 */
export function directionsTo(site: {
	address: string;
	postalCode: string;
	city: string;
	country: string;
}) {
	if (!site.address.trim()) return null;
	const url = new URL("https://www.google.com/maps/dir/");
	url.searchParams.set("api", "1");
	url.searchParams.set(
		"destination",
		[site.address, site.postalCode, site.city, site.country]
			.map((part) => part.trim())
			.filter(Boolean)
			.join(", "),
	);
	return url.href;
}
