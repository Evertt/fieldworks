---
title: Equipment
summary: The units installed at customers' sites, their service history, and the QR codes that take an engineer or a customer straight to one.
section: domains
order: 2
status: built
covers: [domain:equipment]
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

Search by asset number as well as serial number. You can also record the kind of equipment, a description, production date, replacement interval in months, standard hours and price in euros.

A **unit** is one machine installed at a customer's site: a door, a dock leveller, a chiller. Under
**Equipment** the office keeps them. For each unit:

- the **serial number** (the unit's address in the app: `/equipment/<serial>`), manufacturer and
  model, and optionally the customer's own name for it, such as "Automatische deur kantine BES-3";
- its **category**, one of the company's own kinds (Sectionaaldeur, Docklevellers, …), each with
  the engineer specialty that services it;
- its **status**: operational, needs service, out of service or decommissioned;
- its **customer**, its **site**, and optionally the **location** at the site;
- when it was installed, and until when its warranty runs.

A **location** is a named place at a site: "Expeditie noord", "Dock 03", "Kantoor 1e", with a hint
how to find it. Locations let the site's units be found by where they are.

Enter an optional building when you edit a location. Labels and the list then show **Hall A / Dock 03**, for example. Choose the location on a unit or filter the list by location. Office staff can add drawings and instructions on the location page. Anyone who can open that location can read them. Customers see only sites they have access to and can choose a unit to report a breakdown after scanning.

A unit without orders can be deleted. You can [undo](/wiki/across/undo) that within 30 seconds, and
the unit returns with its documents and the same QR code. A new status given to units from the list
can be undone too, and so can deleting a category, which is possible only while no unit has it.
An owner or admin can restore a deleted unit or category for 30 days.

## Service history

A unit's page sums its service up in figures: how many orders, how many open, what the work cost,
and how long between repairs. The order that covers several units, such as a yearly inspection of
fifteen doors, counts for a fifteenth in each. Under them is its timeline, in every shell: its
installation, its reports and orders step by step with their photos as small thumbnails, its
documents, and what the modules add (the door's openings, conditions measured, inspections), with
today's figures above it (see [A unit's timeline](/wiki/domains/unit-timeline) and
[Photos of an order](/wiki/orders/photos)).

## Manuals and documents

A unit keeps its manuals, certificates, drawings and declarations of performance (CE). The office
uploads them on the unit's page; the engineers open them on the unit in their portal, and the
customer's contacts in theirs (see [Manuals and documents](/wiki/domains/unit-documents)).

## QR codes

Every unit and every location has a QR code of its own, printed on a label and stuck on. What it
does depends on who scans it:

| Who scans                | It leads to                                                                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **An engineer**          | the unit (or the place) in the engineer portal, with their open orders for it                                                                                    |
| **A customer's contact** | the unit's page in the customer portal, with **Report a breakdown** as its main button (or, for a place, its documents and **Report a breakdown** for its units) |
| **The office**           | the unit's or the place's page in the office app                                                                                                                 |

The code works only for people who belong: someone signed out is sent to the login page and back
to the same code; someone from another company, or a customer scanning another customer's unit, gets
a "not found", as if there were no such code.

**Scanning in the portals.** A phone's camera app reads the code, and so do the portals
themselves: the Scan tab of the customer portal and of the engineer portal
open the camera full screen. They open only this app's codes; another code, they say, isn't one of
ours, and they never go to another site. Without a camera, or with the camera refused, they offer
to type the serial number printed under the code, which opens that unit.

**Labels from My24Service.** Units and locations that were brought over keep the label they have: the
portals' scanner knows its code and opens the unit or location here. A phone's camera app follows the
link on such a label, so that works once the old link addresses lead to Fieldworks.

**Printing the labels.** On a customer's site, the label sheet prints the QR labels of its
locations and units: A4 with 3 × 8 labels of 70 × 37 mm, each with a code, the name, the serial
number and where it is. One unit or one location can be printed alone.

<TryIt as="engineer" /> <TryIt as="customer" />

<HowItWorks />

**Tables.** `equipment` (the unit), `equipment_location` and `equipment_category`. A unit's site
must be one of its own customer's, and its location one of its own site: both are composite foreign
keys, so the database refuses a mix. A unit with orders can't be deleted, a location with units
can't, and neither can a category in use. `removeEquipment()` keeps a copy of what goes with a unit,
to put back. Serial numbers are unique within a tenant.

**The codes.** The URL is `/q/<token>`. The token is not the record's id: `newQrToken()` makes 24
hex digits (96 random bits) from the platform's cryptographic random numbers, once, when the record is
made. So a code can't be guessed from another one, and it stays the same when the unit is renamed
or moved. A unique index keeps tokens unique across tenants, which the lookup needs: it is the one
place that reads across tenants on purpose, because the code doesn't say whose it is.

**Scanning** is the route `src/routes/q/[token]/+server.ts`:

1. Signed out: redirect to the login page, back to `/q/<token>` afterwards.
2. `resolveQrCode(token, userId)` finds the unit or location, and the user's membership in _its_
   tenant. None means 404. If the user is a customer's contact, the access registry is asked
   whether they may read that unit or location (their customer's, at a site they see), else 404.
3. If the code is of another of the user's organizations, that becomes their current one.
4. `qrDestination(target, viewer)` picks the page for the viewer's shell: `/my/equipment/<serial>`
   or `/my/locations/<id>`, `/portal/equipment/<serial>?via=qr` or `/portal/locations/<id>?via=qr`, or
   `/equipment/<serial>` or `/equipment/locations/<id>`.

Both portals list `/q/[token]` among the routes they own (`shells.ts`), so the page guard doesn't
bounce a scanner away from it.

**Reading a unit** goes through `readUnits(scope)` (`src/lib/equipment/server/units.ts`), which
returns the unit as its audience sees it: the office sees the warranty and a location's QR token,
the engineer the site's contact and access details, the customer's contact only the site's address.
The scopes (`officeUnits()`, `engineerUnits()`, `customerUnits(access)`) take their rows from the
access registry. See [The work record](/wiki/orders/work-record).

- <SourceLink path="src/lib/server/db/schema/equipment.ts" line={98}><code>equipment</code></SourceLink>, <SourceLink path="src/lib/server/db/schema/equipment.ts" line={64} symbol="equipmentLocation"><code>equipment_location</code></SourceLink>
- <SourceLink path="src/lib/equipment/server/qr.ts" line={70}><code>resolveQrCode()</code></SourceLink> and <SourceLink path="src/lib/equipment/server/qr.ts" line={95}><code>qrDestination()</code></SourceLink>
- <SourceLink path="src/routes/q/[token]/+server.ts" line={17} symbol="GET">the <code>/q/[token]</code> route</SourceLink>
- <SourceLink path="src/lib/equipment/labels/labels.remote.ts" line={18}><code>getLabelSheet</code></SourceLink>
- <SourceLink path="src/lib/equipment/detail/service-history.remote.ts" line={18}><code>getServiceHistory</code></SourceLink>
- <SourceLink path="src/lib/equipment/server/equipment.ts" line={14}><code>removeEquipment()</code></SourceLink>
- <SourceLink path="src/lib/equipment/server/operations.ts" line={9}><code>unitStatus</code></SourceLink>, a new status and its undo

<DocsPointer doc="docs/agents/orders.md" section="Units and locations" />
