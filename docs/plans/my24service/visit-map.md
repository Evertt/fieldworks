# A private map of today's visits

**Built on 26 December 2026** as the Map module (`src/modules/map/`). My24's export turned out to hold
coordinates for about 86% of the customers, so option 1 below was chosen: they come over in the import,
and a planner places the rest by hand. No address is looked up anywhere. The background comes from
OpenFreeMap, which learns the area in view and nothing else, as My24's app asks OpenStreetMap. Hosting
it ourselves is a matter of `MAP_STYLE_URL`. An engineer's last position was added on Evert's decision
of 25 December, with the engineer's own say in it. Looking up addresses automatically is still open:
it would send them to a geocoder.

What follows is the plan as it was before.

Decision for Evert — do we have a source of site coordinates, or should we operate an address lookup ourselves?

The current site records contain postal addresses. The [schema map](schema-map.md) deferred geocoding. The mobile map in `apps/my24app/lib/interact/widgets/map.dart` plots existing coordinates and requests external map tiles. It cannot place Fieldworks addresses on a map by itself. A directions link for one job is a deliberate handoff by its viewer. Geocoding a whole day automatically would disclose many more addresses. Even a tile request can reveal the approximate area of a visit.

## Options

- **Import existing site coordinates** if a tenant has them. Allow a planner to place or correct a pin manually. Use a locally served regional basemap with attribution. This avoids address lookups, but a customer with only street addresses will start with an empty map.
- **Host a regional geocoder and basemap** for automatic coverage. Choose the supported countries, data licence, update cadence and hosting budget first. Keep unmatched or ambiguous addresses in a list for the planner to resolve. Recheck a pin whenever the site address changes.
- **Allow an external provider per tenant** only after a manager explicitly enables it and reviews the data sent, retention and cost. Keep the default off. Never include contact details, order text or worker names.

I recommend checking for an existing coordinate export first. No lookup or tile service is configured by this change.

## Scope once a source is chosen

Use the viewer's local day and existing schedule visibility. The planner sees the tenant's visits, the engineer only orders still visible through `engineerOrders()`. Group jobs at the same pin and keep unmapped visits accessible. Link each visit to the appropriate order page. Do not collect live engineer positions. Test revoked assignments, cross-tenant sites, midnight, duplicate pins, and absence of external requests in the default configuration.
