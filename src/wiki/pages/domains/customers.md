---
title: Customers
summary: The companies work is done for, their sites, and how they connect to units and orders; and who from a customer may use the portal.
section: domains
order: 1
status: built
covers: [domain:customers]
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
	import RecordsDiagram from "#wiki/widgets/records/records-diagram.svelte";
</script>

Choose an **Account manager** when creating or editing a customer. Only office members appear.
Select **My customers** on the office list or in the planner app to see your own accounts.
Other office members keep access. A quotation decision for one of your customers appears
under your own records in the bell. Leaving the company clears the assignment.

The office can also record a mobile number, external ID, remarks, maintenance agreement and standard time in minutes. The maintenance agreement, the standard time and the products-without-VAT setting are for information only, as the form and the customer's page say: they change no price, VAT or planning.

A **customer** is a company that owns equipment and orders work. Under **Customers** in the office
app you keep them: a code (`CUST-0001`, numbered by the app), a name, a contact person with email
and phone, a city and country, and a segment (enterprise, mid-market or small business).

A customer's page shows its key figures (open orders, revenue, how many units need attention, the
year it became a customer), its contact, its sites, its units, and what changed lately.
Long lists show the first few, with a button for the rest.

## Yearly budget

Choose **Yearly budget** under **Customers** for the whole company or open a single customer's budget on their page. Pick a year. The office sees expected costs excluding VAT and how much is left or over budget. Managers can change the limit. Leave it blank for no limit. Zero is a limit. Customer limits are independent of the company limit.

- Each contract month counts in the year it starts. Enter costs outside contracts under **Other maintenance**. The company forecast includes other maintenance from every customer.
- Completed work counts on the completion date and scheduled or ongoing work on the scheduled start date. The calculation uses current order prices after contract coverage. Quotes and cancelled work are excluded.
- Replacements follow the installation date and the interval in months. Set a planned replacement date on a unit to replace that cycle with a single date. Check missing prices and intervals before relying on the result. Decommissioned units are excluded.

## Sites

A company rarely has one address. A customer has one or more **sites**, such as "Ede" or
"Hoofdvestiging", and the work is done at a site. For each site you keep:

- the address, its place on the [map](/wiki/modules/map), and a contact for the site if it isn't the customer's;
- how the site likes to be contacted (email, phone, WhatsApp, portal);
- the day and the hours that visits suit it;
- a priority, and **access notes**: "Melden bij receptie expeditie noord."

The engineer sees these on the order, so they know whom to ask for and how to get in. A customer
always keeps at least one site, because its units have to be somewhere.

**All sites, live** on the customer's page shows its sites in one view, worst first, as its head
office follows them in the portal (see [All sites](/wiki/domains/sites-overview)), and each site has
a printable maintenance report (see [Site report](/wiki/domains/site-report)).

## How the records connect

<RecordsDiagram />

Read an arrow as "has": a customer has sites, units and orders. A site has locations (named places
such as "Dock 03") and units. A unit is at one site and may be at one of that site's locations.
An order is for a customer, is about some of that customer's units (none for a survey or a new
installation), and may have an engineer. The customer's units, the order's units and the unit's
site are always the same customer's: the database refuses a mix.

## Portal access

A customer's contacts can use the customer portal. From the customer's page, under **Portal
access**, an owner or admin invites a contact by email, for all of the customer's sites or for
some of them. The contact accepts the invitation, gets an account, and from then on sees only that
customer's orders, units and sites. Revoking access removes them. Everyone in the office can see
who has access; only owners and admins can change it.

<TryIt as="planner" />

## Deleting a customer

A customer can be deleted only while it has no units and no orders; the page says how many it has
instead. You can [undo](/wiki/across/undo) it within 30 seconds: the customer returns with its sites
and its contacts' portal access. An owner or admin can restore the customer for 30 days.
If a contact's account is gone, the customer can come back without that contact.

A site can be deleted only while it has no units, and never the
customer's last one. A module that keeps records at a site (the docks' dock positions, an energy
site) can refuse too, and says what to remove first. Deleting a site can't be undone.

<HowItWorks />

**Four tables.** `customer`, `customer_site` and (for the portal) `portal_contact` and
`portal_contact_site`. Every one has an `organizationId`, and references between them are composite
foreign keys that include the tenant, so a row can't point into another tenant. Where a record must
belong to the same customer (a unit's site, an order's units, a contact's sites) the key pairs
`customer_id` too. The diagram above is drawn from those keys.

**Codes.** A customer's code is picked by `nextNumber(tx, "customer")` in the same transaction that
inserts it, so concurrent creates can't pick the same one. It's unique within a tenant; another
tenant may use the same code.

**Removing is a definition, not a function.** `removeCustomer` is made by `defineRemoval()`: it
finds the customer in the tenant or answers 404, asks the `blockers` (units and orders), deletes it
and logs it, in one transaction. The customer's page and the list's bulk delete share it. Sites do
the same in `removeSite()`, where the modules vote through the `removingSite` extension point.

**Portal contacts** are members with the role `customer`, linked to a `portal_contact`. Every query
of theirs is scoped to the tenant, their customer and their sites (`ofCustomer()`, `atSites()`,
`customerOrders()`), and the access registry decides the rest. See
[Roles and shells](/wiki/start/roles-and-shells).

**What a site shows** depends on who reads it. The office, and an engineer at the sites of their orders, see the
contact preferences and access notes (the `onSite` columns); a customer's contact sees only the address.

- <SourceLink path="src/lib/server/db/schema/customers.ts" line={9}><code>customer</code></SourceLink> and <SourceLink path="src/lib/server/db/schema/customers.ts" line={45} symbol="customerSite"><code>customer_site</code></SourceLink>
- <SourceLink path="src/lib/server/db/schema/portal.ts" line={16} symbol="portalContact"><code>portal_contact</code></SourceLink>
- <SourceLink path="src/lib/customers/server/customers.ts" line={13}><code>removeCustomer</code></SourceLink>
- <SourceLink path="src/lib/customers/detail/portal-access.remote.ts" line={119}><code>invitePortalContact</code></SourceLink>
- <SourceLink path="src/wiki/widgets/records/records-diagram.svelte">the diagram</SourceLink>

<DocsPointer doc="docs/agents/tenancy.md" section="Tenancy" />
