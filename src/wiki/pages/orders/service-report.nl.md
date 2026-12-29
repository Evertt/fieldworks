---
title: Het servicerapport
summary: De getekende werkbon die een klant van een afgeronde klus bewaart. Wie krijgt de pdf en wie krijgt een link naar het klantportaal?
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

De monteur kiest bij het afronden wie de werkbon per e-mail krijgt. Het kantoor kan hem vanaf de opdrachtpagina opnieuw mailen, ook van een
opdracht die het zelf heeft afgerond. Is de opdracht of het adres van de klant veranderd nadat de pagina
werd geopend, dan vraagt de app eerst opnieuw te kijken, want een verstuurde mail kun je niet
terughalen. **Werkbon (pdf)** opent hem op de opdrachtpagina van kantoor, in
het monteursportaal en in het klantportaal. Erop staan:

- het logo en de gegevens van het bedrijf, uit **Instellingen**;
- de klant, de vestigingen, de omschrijving en de opmerkingen voor de klant;
- de apparaten, de gewerkte tijd (ook als alleen een totaal is ingevuld) en de monteurs;
- de gebruikte materialen, zonder prijzen, en de afgeronde checklists, als die modules aanstaan;
- beide handtekeningen, of waarom de klant niet tekende.

Hij wordt gemaakt als iemand hem opent of mailt, van de opdracht zoals die dan is. Er wordt geen
kopie bewaard, dus na een correctie kan het kantoor een nieuwe sturen. Een klantcontact opent alleen
zijn afgeronde opdrachten, met alleen de apparaten op zijn vestigingen. Bij één vestiging kan de monteur ook iemand zonder account een pdf sturen. Bij meerdere vestigingen krijgt alleen een actief klantcontact met toegang tot al die vestigingen de volledige pdf. Een apart gekozen ontmoetingsplek telt ook mee.

Heeft de monteur **Uitgevoerd werk** ingevuld, dan staat dezelfde tekst op de werkbon, in de pdf en in de bijlage. Een klantcontact dat maar een deel van de vestigingen mag zien, krijgt de tekst nergens te zien. Interne notities blijven op kantoor en bij de monteurs.

Met **Maak verslag** zet je vóór het tekenen de omschrijving en je eigen tekst in een verslag. Afgeronde checklists kunnen resultaten en advies voor de klant toevoegen. Je kiest zelf welke opgeslagen hoeveelheden materiaal je vermeldt. Alleen de tekst die je opslaat komt in het gedeelde verslag. Het voorbeeld blijft op het scherm en er gaan geen gegevens naar een AI-model. Verander je later een hoeveelheid, dan verandert de lijst met materialen in de pdf mee. Controleer ook het verslag, want de tekst verandert niet vanzelf.

Elke ontvanger krijgt een eigen mail. Wie niet voor de pdf in aanmerking komt, krijgt alleen een link naar het klantportaal. Na inloggen zie je de gegevens die je mag bekijken. De link geeft geen extra toegang. Bij opnieuw versturen controleert de app de toegang opnieuw.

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
- <SourceLink path="src/lib/orders/server/work-record.ts" line={201}><code>printedWorkOrder()</code></SourceLink>
- <SourceLink path="src/modules/checklists/detail/work-order.svelte">de afgedrukte pagina</SourceLink>

<DocsPointer doc="docs/agents/orders.md" section="The work record" />
