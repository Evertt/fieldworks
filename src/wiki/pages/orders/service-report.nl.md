---
title: Het servicerapport
summary: De getekende werkbon die een klant van een afgeronde klus bewaart. Hij is een pdf, en zit bij de mail die de klant krijgt.
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

Als een klus klaar is, verwacht de klant iets wat hij kan bewaren: wat er gedaan is, door wie, en
beide handtekeningen. In de branche heet dat de **werkbon**, en zo heet hij hier ook: de werkbon is
tegelijk het servicerapport. Elke afgeronde opdracht heeft er een als pdf.

## De pdf

De monteur kiest bij het afronden wie de werkbon per e-mail krijgt; de pdf zit erbij, dus de klant
heeft geen account nodig. Het kantoor kan hem vanaf de opdrachtpagina opnieuw mailen, ook van een
opdracht die het zelf heeft afgerond. Is de opdracht of het adres van de klant veranderd nadat de pagina
werd geopend, dan vraagt de app eerst opnieuw te kijken, want een verstuurde mail kun je niet
terughalen. **Werkbon (pdf)** opent hem op de opdrachtpagina van kantoor, in
het monteursportaal en in het klantportaal. Erop staan:

- het logo en de gegevens van het bedrijf, uit **Instellingen**;
- de klant, de vestigingen, de omschrijving en de opmerkingen voor de klant;
- de apparaten, de gewerkte tijd (ook als alleen een totaal is ingevuld) en de monteurs;
- de gebruikte materialen, zonder prijzen, en de afgeronde checklists, als die modules aanstaan;
- beide handtekeningen, of waarom de klant niet tekende.

Bij werkbonnen uit de proefversie **Bezoek controleren** bevatten de pdf, de e-mail en de afdruk de goedgekeurde tekst en handtekeningen. Zolang een correctie op akkoord wacht, blijft die versie geldig. Tekent de klant opnieuw, dan staat op de nieuwe bon wie wat heeft gewijzigd en waarom. De handtekening van de monteur blijft op het origineel staan. Kantoor kan de nieuwe pdf opnieuw mailen. Een contactpersoon moet toegang hebben tot de hele ondertekende bon.

Bij oudere werkbonnen zonder opgeslagen versie gebruikt de pdf de opdrachtgegevens op het moment van downloaden. Een contactpersoon ziet alleen afgeronde opdrachten en de apparaten op de eigen vestigingen. De gemailde pdf toont alle apparaten van de opdracht.

## De pagina om af te drukken

Bij een opdracht met checklists (ingevuld of niet) heeft de pagina van de opdracht een knop
**Werkbon**. Die opent de werkbon, opgemaakt voor A4, zonder het menu van de app, met een knop
**Afdrukken** die het printvenster van de browser gebruikt (waarmee je ook een pdf kunt bewaren).
Erop staan:

- de opdracht: het nummer, type, status, datum en de monteur;
- de klant, en de vestiging waar het werk was;
- de apparaten, elk met zijn checklist: elk punt met zijn uitkomst, gegroepeerd, en de opmerkingen;
- de handtekeningen van de monteur en de klant, met de namen.

Het kantoor en de klantcontacten kunnen hem allebei openen. Een klantcontact ziet de
versie die voor hem geschreven is: alleen de apparaten op zijn vestigingen, geen notities van de
monteur, en van het kantoorgedeelte van een checklist alleen dat het kantoor het heeft afgerond. Een
klantcontact kan alleen de werkbon van een afgeronde opdracht openen.

Hij hoort bij de module **Werkbonnen** (`checklists`), omdat de checklists het grootste deel van de
pagina zijn. Zonder die module heeft een opdracht de pdf.

<TryIt as="planner" /> <TryIt as="customer" />

<HowItWorks />

**De gegevens zijn het werkverslag.** De werkbon wordt gebouwd uit het werkverslag van de opdracht
(zie [wat er van het werk wordt bijgehouden](/wiki/orders/work-record)): `readPrintedOrder(ref, viewer)`
neemt het bereik van `printedWorkOrder(ref, viewer)` (voor kantoor elke opdracht; voor een
klantcontact diens afgeronde opdrachten, met alleen de apparaten op zijn vestigingen) en leest de
opdracht, de klant en het verslag. `loadWorkOrder(number, viewer)` in de checklistsmodule voegt elke
checklist van de getoonde apparaten toe. Die ene functie bedient twee pagina's, dus de versie van
kantoor en die van de klant komen uit dezelfde regels.

**De pagina** is `detail/work-order.svelte`, verpakt in `PrintSheet` met de printstijlen van de
pagina. Het is de enige plek waar de opmaak wordt bepaald. Het kantoor komt er via
`/checklists/work-orders/[number]`, en het klantportaal heeft een eigen route in dezelfde module.
Beide zijn te bereiken met een link op de checklistkaart in een slot (een plek op een pagina waar een module iets
kan neerzetten) op de pagina van de opdracht. Op kantoor (`orders.detail.side`) staat de kaart er
als de opdracht checklists heeft, ingevuld of niet. In het portaal (`client.order`) toont hij de
afgeronde checklists, en krijgt hij de knop zodra de opdracht klaar is.

**De pdf** begint met dezelfde `readPrintedOrder()`: `readWorkOrder(id, viewer)` leest hem en
`workOrderPdf()` tekent hem. Modules voegen hun
deel toe via `orders.workOrderParts`: materialen wat er is gebruikt, checklists de afgeronde van de
getoonde apparaten. Hij wordt getekend met `pdfSheet()`, net als facturen, dus de server heeft er
geen browser voor nodig. `signedMail()` leest hem samen met de adressen, in de transactie, en
tekent hem als die is bewaard, en `/work-orders/[id]` geeft hem aan wie hem van `printedWorkOrder()` mag lezen.

- <SourceLink path="src/lib/orders/server/work-order-pdf.ts" line={26}><code>workOrderPdf()</code></SourceLink>
- <SourceLink path="src/lib/server/pdf.ts" line={48}><code>pdfSheet()</code></SourceLink>
- <SourceLink path="src/modules/checklists/server/work-order.ts" line={21}><code>loadWorkOrder()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/work-record.ts" line={184}><code>printedWorkOrder()</code></SourceLink>
- <SourceLink path="src/modules/checklists/detail/work-order.svelte">de afgedrukte pagina</SourceLink>

<DocsPointer doc="docs/agents/orders.md" section="The work record" />
