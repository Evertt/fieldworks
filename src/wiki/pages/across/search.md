---
title: Search
summary: One search in the office's header finds records of every kind, opens any page and starts something new.
section: across
order: 1.5
status: built
covers: []
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

A customer calls about "that invoice, the one ending in 0142". You don't have to know which list to
open: the search at the top of every office page looks in all of them.

Click it, or press `/`, `Ctrl+K` or `⌘K`, from any page. On a phone it is the magnifying glass.

- **Records.** Orders, customers, equipment and engineers, and what the modules that are on add:
  quotations, invoices, contracts, materials and purchase orders. The last digits of a number are
  enough, and several words narrow it down: "riedel door" finds Riedel's orders about a door.
- **The closest match comes first.** A customer's name finds the customer, then their orders. Each
  kind shows its five best, and **All results in Orders** opens that list with your search in it.
- **Pages.** Type a part of a section's name, such as "sched", and press Enter to go there. The
  settings and your own account are there too.
- **Something new.** Before you type anything, it offers what you can make: a new order, customer,
  unit or engineer, or a contract, an invoice or a material.

The arrow keys walk through what it found, Enter opens it and Escape closes the search. It finds
only your own organization's records.

<TryIt as="planner" />

<HowItWorks />

Every kind of record is a `RecordSource`, the same description a list's customer filter searches
with: where the records are, which columns are searched and how one reads. The core's four are in
`searchRecords()`, which asks for the best few of each kind at once and puts the kind with the closest match first:
its number or name is what was typed, then a number that ends with it, then a name that starts with
it.

A module adds its kinds through the collector `searchSources`, declared in <SourceLink path="src/lib/search/extensions.ts" line={30} symbol="searchSources">extensions.ts</SourceLink>, so
a module that is switched off is never asked. Each source is scoped to the organization by the same
rule as its list. The link to a record comes from its type in the
[activity log](/wiki/across/activity-log), which already knows every record's page.

The pages and the new things aren't a list of their own. They follow from the sidebar's navigation
and from the modules' "new" pages, so a new module's section is found the day it is switched on.

<DocsPointer doc="docs/agents/modules.md" section="Extension points" />
