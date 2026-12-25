---
title: Zoeken
summary: Eén zoekvak in de kopbalk van het kantoor vindt elk soort record, opent elke pagina en begint iets nieuws.
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

Een klant belt over "die factuur, die eindigt op 0142". Je hoeft niet te weten welke lijst je moet
openen: het zoekvak boven aan elke kantoorpagina zoekt in allemaal.

Klik erop, of druk op `/`, `Ctrl+K` of `⌘K`, vanaf elke pagina. Op een telefoon is het het vergrootglas.

- **Records.** Opdrachten, klanten, apparaten en monteurs, en wat de modules die aan staan toevoegen:
  offertes, facturen, contracten, materialen en inkooporders. De laatste cijfers van een nummer zijn
  genoeg, en met meer woorden zoek je preciezer: "riedel deur" vindt de opdrachten van Riedel over een deur.
  Je vindt een record op alles waarop zijn eigen lijst het vindt, zoals het assetnummer van een apparaat.
- **De beste treffer staat bovenaan.** De naam van een klant vindt de klant, en daarna diens
  opdrachten. Van elk soort zie je de beste vijf, en **Alle resultaten in Opdrachten** opent die lijst met je zoekopdracht erin.
- **Pagina's.** Typ een deel van de naam van een onderdeel, zoals "plan", en druk op Enter om erheen
  te gaan. De instellingen en je eigen account staan er ook bij.
- **Iets nieuws.** Voordat je iets typt, zie je wat je kunt maken: een nieuwe opdracht, klant,
  apparaat of monteur, of een contract, een factuur of een materiaal.

Met de pijltjestoetsen loop je door de resultaten, Enter opent er een, en met Escape of door terug te
gaan sluit je het zoekvak. Zolang het nog zoekt, blijven de vorige resultaten vaag staan en wacht Enter
op de nieuwe. Het
vindt alleen de records van je eigen organisatie.

<TryIt as="planner" />

<HowItWorks />

Elk soort record is een `RecordSource`, dezelfde beschrijving waarmee het klantfilter van een lijst
zoekt: waar de records staan, in welke kolommen gezocht wordt en hoe je er een leest. Een lijst
waarin de server zoekt, maakt de zijne met `listRecords()`, zodat de lijst en de zoekfunctie dezelfde records
vinden. Elk domein heeft zijn bron (`orderSearch()`, `customerSearch()`), en `searchRecords()` vraagt de beste paar van elk soort tegelijk op en zet het soort met de beste treffer
bovenaan: het nummer of de naam is wat er getypt is, dan een nummer dat erop eindigt, dan een
naam die ermee begint.

Een module voegt zijn soorten toe via de collector `searchSources`, gedeclareerd in <SourceLink path="src/lib/search/extensions.ts" line={39} symbol="searchSources">extensions.ts</SourceLink>,
dus een module die uit staat wordt nooit gevraagd, en een module waarvan de zoekopdracht mislukt, valt weg. Elke
bron is beperkt tot de organisatie met dezelfde regel als zijn lijst, en tot wat je volgens de
[toegangsregels](/wiki/internals/permissions) mag zien. De link naar een record komt van zijn type in het
[activiteitenlog](/wiki/across/activity-log), dat de pagina van elk record al kent.

De pagina's en de nieuwe dingen zijn geen eigen lijst. Ze volgen uit de navigatie van de zijbalk en
uit de "nieuw"-pagina's van de modules, dus het onderdeel van een nieuwe module is te vinden vanaf
de dag dat hij aan gaat.

<DocsPointer doc="docs/agents/modules.md" section="Extension points" />
