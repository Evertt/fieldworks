---
title: Materialen
summary: Onderdelen en verbruiksartikelen met prijzen en voorraad, en wat opdrachten ervan gebruiken.
---

<script>
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import SourceLink from "#wiki/parts/source-link.svelte";
  import TryIt from "#wiki/parts/try-it.svelte";
</script>

Materialen is de catalogus van onderdelen en verbruiksartikelen, elk met een prijs en een
voorraad, en de koppeling tussen die artikelen en de opdrachten die ze gebruiken. Het menu-item
staat in de zijbalk na Monteurs.

Kies je **Maak verslag** in het monteursportaal, vink dan alleen de hoeveelheden aan die je hebt gebruikt. Een artikel op de opdracht kan nog een reservering zijn. Het voorbeeld bevat geen prijzen en verandert niets aan de voorraad of de materialen op de opdracht.

Het monteursportaal controleert de opgeslagen regels opnieuw voordat de voorraad wijzigt. Heeft een collega intussen iets aangepast? Controleer je eigen wijzigingen voordat je **Mijn wijzigingen wissen en opgeslagen regels laden** kiest. Voer de wijzigingen die je wilt houden opnieuw in.

## Wat de module toevoegt

- **Een catalogus.** Elk materiaal heeft een artikelnummer, een naam, een eenheid (stuks, meter,
  kilogram of liter), een lijstprijs per eenheid en een voorraad. Een prijs wijzigen raakt bestaande
  opdrachten niet: die houden de prijs waarvoor ze zijn aangeboden. Een materiaal dat op een
  opdracht staat, kan niet worden verwijderd. Verwijder je een ander materiaal, dan kun je dat
  binnen 30 seconden [ongedaan maken](/wiki/across/undo): het komt terug met zijn voorraadhistorie,
  en met zijn plek in Onderdelen Shop als het die had. Een eigenaar of beheerder kan het tot
  30 dagen na het verwijderen terugzetten. In beide gevallen moet de naam nog vrij zijn.
- **Een voorraadboek.** Voorraad wordt nooit bewerkt, hij beweegt. Elke wijziging is een mutatie:
  de beginvoorraad, **Ontvangen**, een **telcorrectie** (je vult in wat je hebt geteld en het
  verschil wordt vastgelegd), **Verbruikt op opdracht**, **Retour van opdracht**, en met
  Onderdelen Shop **Gereserveerd voor bestelling** en **Vrijgegeven van bestelling**. De pagina van
  een materiaal toont de historie, de nieuwste eerst, en welke opdrachten het gebruiken. Een
  voorraad staat als **Op voorraad**, **Laag** (onder 10 stuks, of 50 meter, kilogram of liter) of
  **Niet op voorraad**.
- **Materialen op opdrachten.** Het opdrachtformulier krijgt een onderdeel materialen: regels met
  een materiaal en een aantal. De materialen zijn een **kostenpost** in de prijs van de opdracht,
  dus het totaal van de opdracht, de factuur en het dashboard tellen ze mee. Het aantal moet passen
  bij de eenheid van het materiaal.
- **De voorraad volgt de status.** Een opdracht houdt de voorraad van zijn materialen vast **vanaf
  Ingepland**: Ingepland, In behandeling, Afgerond en Gefactureerd. Een opdracht met de status
  Nieuw, een opdracht die nog geaccepteerd moet worden en een geannuleerde opdracht houden niets
  vast. Inplannen neemt de voorraad, annuleren geeft hem terug, en de opdracht verwijderen geeft
  terug wat hij nam. Is er niet genoeg, dan wordt de wijziging geweigerd met een bericht als "Nog
  maar 3 st. ... op voorraad", bij de regel in het formulier.
- **Op locatie.** Zoek op naam of nummer. Een exact nummer staat bovenaan, daarna wat er in je bus
  ligt. Voordat je typt, zie je soms maximaal drie beschikbare onderdelen voor deze opdracht.
  Bij een afgekeurd controlepunt zie je het bijbehorende onderdeel van dat apparaat en de
  artikelen die in de Onderdelen Shop aan dat punt gekoppeld zijn. Bij meerdere apparaten zie je het
  serienummer erbij. Bij één apparaat kun je ook artikelen zien die aan de andere onderdelen
  ervan gekoppeld zijn. **In de bus** betekent dat je het bij je hebt. Voorstellen staan alleen
  in de zoeklijst en komen niet op de werkbon. Kies een
  onderdeel, controleer het aantal en de plek en sla op om het van de voorraad af te halen.
- **Materiaal scannen.** Kantoor kan bij het materiaal de barcode van de leverancier invullen, ook
  de nullen aan het begin. Monteurs kunnen die code of het artikelnummer scannen vanuit het zoekveld.
  De beelden blijven op het toestel. Bij één resultaat kun je meteen het aantal invullen. Bij een
  gedeelde code kies je het juiste materiaal uit de lijst. Is de code onbekend of werkt de camera
  niet, dan kun je typen. Scan je dezelfde regel twee keer, dan blijft het aantal staan. De voorraad
  verandert pas als je opslaat.
- **Lees typeplaatje.** Tik in de iOS-app op de tekstscanner naast de barcodescanner. Maak een tijdelijke foto of kies er een uit je bibliotheek. Je toestel zoekt naar bijpassende artikelnummers. Let op onvolledige nummers en het verschil tussen de letter O en de nul. Open een resultaat in de gewone lijst en kies daar het materiaal. Met annuleren wis je de zoekopdracht. De app uploadt deze foto nooit.
- **Onderdelen buiten de catalogus.** Een onderdeel dat je niet bijhoudt, zoals een bout die onderweg
  is gekocht, komt met zijn naam op de opdracht, met een aantal en een eenheid. De monteur voegt het
  toe vanuit dezelfde zoeklijst en ziet geen prijs. Kantoor vult de prijs in op de pagina van de
  opdracht, en kan daar zelf ook zo'n onderdeel toevoegen. Zolang er een zonder prijs is, kan de
  opdracht niet gefactureerd worden. Deze onderdelen gaan niet van de voorraad af.
- **Bussen en andere plekken.** Bij de instellingen van de module voegt een eigenaar of beheerder de
  plekken toe die naast het magazijn voorraad bewaren: de bus van een monteur, of een tweede
  magazijn waar iedereen uit pakt. De pagina van een materiaal toont dan wat waar ligt, en
  **Verplaatsen** brengt het van de ene plek naar de andere. Een regel van een opdracht zegt waar
  het materiaal vandaan komt. In de app ziet een monteur de eigen bus, de gedeelde plekken en het
  magazijn, en een onderdeel dat in de bus ligt wordt daaruit gepakt.

### Waar je het ziet

- Het dashboard heeft een tegel Lage voorraad.
- De pagina van een apparaat toont de onderdelen die op zijn afgeronde opdrachten zijn gebruikt.

### Werkt samen met

Materialen heeft niets nodig. **Onderdelenbeheer** wordt erdoor verrijkt: een materiaal is het
artikel van een onderdeel. Zie [Onderdelenbeheer](/wiki/modules/condition).
[Onderdelen Shop](/wiki/modules/parts-shop) heeft Materialen nodig, want zijn artikelen zijn
materialen.

<TryIt as="planner" />

<HowItWorks />

Materialen hoorde bij de kern voordat het een module werd. Dat maakt het het voorbeeld van een
module waarvan de tabellen vroeger van de kern waren: opdrachtregels en het voorraadboek. De
module haakt op drie punten in op de opdracht, allemaal in `server/index.ts`:

- `orders.costs`: de materialen van de opdracht als kostenpost in de prijs.
- `orders.saving`: de regels van de opdracht en de voorraad die volgt uit de status worden ermee
  opgeslagen, in de transactie van de opdracht. Een tekort levert een `Refused` op, die het
  formulier bij de velden toont.
- `condition.articles`: de materialen als artikelen van onderdelen (als Onderdelenbeheer aan staat).

Het deel van het opdrachtformulier wordt getypeerd en gevalideerd door een valibot-schema
(`form-parts/orders.form.ts`) dat de generator verzamelt in het veld `modules.materials` van het
formulier, zodat SvelteKit het op de server en in de browser valideert. Het monteursportaal slaat
regels op met dezelfde code (`changeLines()` in `server/lines.ts`), dus beide doen het op dezelfde manier. De enige
die in het voorraadboek schrijft, is `moveStock()`, en de
voorraad van een materiaal op een plek is de som van zijn mutaties daar (`server/places.ts`), met de
rest in het magazijn. `moveOrderStock()` neemt of geeft terug wat
de regels en de status van een opdracht zeggen dat hij moet vasthouden: het verschil tussen wat hij
volgens het voorraadboek vasthoudt en wat hij nu zou moeten vasthouden. Daarom wordt een opdracht
waarvan de status veranderde terwijl de tenant materialen uit had staan, rechtgezet de volgende
keer dat hij wordt opgeslagen. Voor modules die Materialen nodig hebben (Onderdelen Shop) biedt
`api/stock.server.ts` `reserveStock()` en `releaseStock()` om voorraad apart te zetten binnen de
transactie van de aanroeper.

- <SourceLink path="src/modules/materials/module.ts">module.ts</SourceLink>: het manifest, en <SourceLink path="src/modules/materials">de map van de module</SourceLink>.
- <SourceLink path="src/modules/materials/model.ts" line={60}>holdsStock()</SourceLink>: welke statussen
  voorraad vasthouden.
- <SourceLink path="src/modules/materials/server/stock.ts" line={218}>moveOrderStock()</SourceLink>:
  het voorraadboek volgt de opdracht.
- <SourceLink path="src/modules/materials/form-parts/orders.form.ts">orders.form.ts</SourceLink>: het
  deel van het formulier.

<DocsPointer doc="docs/agents/modules.md" section="Modules" />
