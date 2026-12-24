---
title: Het systeem in diagrammen
summary: De mensen, de apps, de server en waar die mee praat, en de lagen binnen in de server.
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import ServerLayers from "#wiki/widgets/server-layers/server-layers.svelte";
	import SystemMap from "#wiki/widgets/system-map/system-map.svelte";
</script>

Eén server en één database bedienen het kantoor, de monteurs en de klanten. De twee diagrammen op
deze pagina gaan van buiten naar binnen. Klik op alles met een gestippelde streep eronder om te
lezen wat het is.

## Het systeem en wat eromheen zit

<SystemMap />

## Binnen in de server

Elke aanroep gaat door één gate, en daarna doen de domeinen en modules het werk. Van de pagina's
die mensen zien, bovenaan, tot de database onderaan:

<ServerLayers />

## Meer diagrammen

- [Van melding tot factuur](/wiki/orders/report-to-invoice): de belangrijkste werkstroom, stap voor
  stap.
- [De levenscyclus van een opdracht](/wiki/orders/lifecycle): de statussen, en wie een opdracht van de ene
  naar de andere brengt.
- [Overzicht van de modules](/wiki/modules/overview): de modules, en welke op welke voortbouwen.
- [Wat er gebeurt als je iets opslaat](/wiki/internals/one-change): één wijziging, van de pagina tot
  bij iedereen die het record open heeft.
- [Het datamodel](/wiki/internals/data-model): elke tabel, en wat waarnaar verwijst.

<HowItWorks />

- **Eén app, twee plekken om te draaien.** Dezelfde SvelteKit-build draait in een
  [Durable Object bij Cloudflare](/wiki/internals/cloudflare) of op een Node-server. Het beginpunt
  voor Cloudflare is <SourceLink path="cloudflare/entry.ts" />.
- **De kern importeert nooit een module.** Modules bereiken de pagina's en de serverlogica van de kern
  via [uitbreidingspunten](/wiki/internals/extension-points), en een lintregel en een generator
  bewaken dat.
- **De aantallen in het diagram** (modules, tabellen) worden geteld als de wiki wordt gebouwd, dus ze
  raken niet verouderd. <SourceLink path="scripts/wiki-app.ts" /> leest de tabellen uit de nieuwste
  momentopname van het schema.

<DocsPointer doc="docs/agents/structure.md" />
