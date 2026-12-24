---
title: The system in diagrams
summary: The people, the apps, the server and what it talks to, and the layers inside the server.
section: internals
order: 0
status: built
covers: []
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import ServerLayers from "#wiki/widgets/server-layers/server-layers.svelte";
	import SystemMap from "#wiki/widgets/system-map/system-map.svelte";
</script>

One server and one database serve the office, the engineers and the customers. The two diagrams on
this page go from the outside in. Click anything with a dotted underline to read what it is.

## The system and what is around it

<SystemMap />

## Inside the server

Every call passes one gate, then the domains and modules do the work. From the pages people see at
the top to the database at the bottom:

<ServerLayers />

## More diagrams

- [From report to invoice](/wiki/orders/report-to-invoice): the main workflow, step by step.
- [Order lifecycle](/wiki/orders/lifecycle): the statuses, and who moves an order between them.
- [Modules overview](/wiki/modules/overview): the modules, and which ones build on which.
- [What happens when you save](/wiki/internals/one-change): one change, from the page to everyone
  who has the record open.
- [The data model](/wiki/internals/data-model): every table, and what refers to what.

<HowItWorks />

- **One app, two places to run.** The same SvelteKit build runs in a
  [Durable Object on Cloudflare](/wiki/internals/cloudflare) or on a Node server. The entry point
  for Cloudflare is <SourceLink path="cloudflare/entry.ts" />.
- **Core never imports a module.** Modules reach core pages and server logic through
  [extension points](/wiki/internals/extension-points), and a lint rule and a generator keep it that
  way.
- **The numbers in the diagram** (modules, tables) are counted when the wiki is built, so they can't
  go stale. <SourceLink path="scripts/wiki-app.ts" /> reads the tables from the newest snapshot of
  the schema.

<DocsPointer doc="docs/agents/structure.md" />
