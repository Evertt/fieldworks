---
title: Het datamodel
summary: Elke tabel in de database, wat erin staat, en welke tabellen naar welke verwijzen.
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DataModel from "#wiki/widgets/data-model/data-model.svelte";
</script>

Elke tabel met bedrijfsgegevens hoort bij één organisatie, en de verwijzingen noemen die organisatie
ook, dus records van twee bedrijven kunnen nooit per ongeluk gekoppeld raken.
[Tenancy](/wiki/internals/tenancy) legt uit hoe.

Het diagram begint met de belangrijkste records. Kies een ander deel om alle tabellen daarvan te zien,
of typ de naam van een tabel om ernaartoe te gaan.

<DataModel />

<HowItWorks />

De tabellen, kolommen en verwijzingen worden uit de nieuwste momentopname van het schema gelezen als de
wiki wordt gebouwd, dus het diagram toont de database zoals de code die heeft. Een test faalt als een
tabel in geen enkel deel zit, of geen regel heeft die zegt wat erin staat.

- De tabellen van de kern staan in <SourceLink path="src/lib/server/db/schema.ts" />, en die van een module
  in zijn eigen map `server/`.
- `tenantTable()` en `tenantRef()` leggen een tabel en de verwijzingen vast met de organisatie erin.
- `pnpm db:generate` schrijft een migratie en de momentopname die dit diagram leest.

<DocsPointer doc="docs/agents/database.md" />
