---
title: Map
summary: The day's visits on a map, and where engineers last were if they share it.
section: modules
order: 21
status: built
covers: [module:map]
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

The map shows where the day's work is, so you can see at a glance who is near what. Its sidebar entry
sits right after Schedule.

## The day's visits

Each visit planned that day is a pin at its site, in the colour of the order's status. Visits at one
site share a pin with their number on it. Beside the map is the same day as a list, by engineer, with
the visits nobody is assigned to at the end. Choose a pin to mark its visits in the list, or **Show**
on a visit to find its pin. The arrows go a day back or ahead, and cancelled orders don't show.

An order that covers several sites is at the one chosen as its work site, or else at its first unit's.

## Putting a site on the map

A site that isn't on the map yet has a button **Put on the map** at its visits. Zoom in to the street, move
the map until the cross is on the right spot and choose **It's here**. It starts near the customer's town if another
site there is already on the map. To correct a pin, choose it and then **Move the pin**.

The place belongs to the address: when the address changes, the site leaves the map until someone
puts it back. Customers brought over from My24Service come with the places that were known there.

## Where engineers are

On today's map, a round mark with initials is where an engineer last was. The list beside the map has
their names and how long ago it was; choose one to find the mark.

Engineers decide this themselves. **My work** asks them once. If they share it, their location is sent
when they open that page, or come back to it after ten minutes or more, and never in between. Only the
last place is kept. The office sees it for a day at most, and it's deleted within a day after that. They
can stop at any time, which removes it at once.

<TryIt as="planner" />

<HowItWorks />

A site's place is two columns of `customer_site`. `placeSite()` sets them with the version the page
showed, and `changeSite()`, which every change of a site goes through, clears them when the address
changes.

An engineer's answer and last place are one row of `engineer_position`, which each new place
overwrites. It counts for the account that gave it, so a new account of the same engineer is asked
again. Starting to share and sending a place are two commands: a place that comes in after they stopped
is dropped. Nothing keeps a copy: not the activity log, not the browser's cache or the app's, and not
the deletions Undo can bring back. A new place is announced to the open maps with `announceChange()`,
and the daily run clears the places older than a day, also where the module is switched off.

MapLibre draws the background, in a chunk that only this page loads. The pins are the page's own
buttons, laid over it, so they stay when the background doesn't come. It comes from OpenFreeMap by
default: the browser asks it for the pieces of map in view, so it learns which area someone looks at,
but no names, addresses or orders. `MAP_STYLE_URL` points it to another server, or with `none` leaves
the background out.

- <SourceLink path="src/modules/map/map.remote.ts" line={16}>getMap()</SourceLink>: the day's visits.
- <SourceLink path="src/modules/map/map/visit-map.svelte">visit-map.svelte</SourceLink>: the map and its pins.
- <SourceLink path="src/modules/map/server/positions.ts" line={110}>keepPosition()</SourceLink>: an
  engineer's last place.

<DocsPointer doc="docs/agents/modules.md" section="Map" />
