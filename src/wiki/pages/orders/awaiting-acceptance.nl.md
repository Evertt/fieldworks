---
title: Te accepteren opdrachten
summary: Hoe een storing die een klant meldt, wacht tot een planner hem accepteert of afwijst, en wat hij tot die tijd wel en niet telt.
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

Een klant die een apparaat ziet uitvallen, belt niet naar kantoor: hij opent het klantportaal en
kiest **Storing melden**, bij het apparaat (of door de QR-code te scannen), met wat er aan de hand is
(deur sluit niet, schade, geluid of anders: niet verplicht), een beschrijving, tot vijf foto's en een
urgentie (normaal, hoog of stilstand; op kantoor heet die laatste spoed). Daarmee ontstaat een opdracht, maar nog geen werk. De opdracht
heeft de status **Nieuw (te accepteren)** tot een planner beslist.

## Wat de klant ziet

Zijn opdracht staat erbij als wachtend op kantoor. Zodra de planner beslist, ziet hij dat
veranderen: ingepland, met de voornaam van de monteur, of **afgewezen, met de reden die de planner
schreef**.

## Wat het kantoor ziet

- Een badge bij **Opdrachten** in het menu en een kaart op het dashboard tellen de meldingen die
  wachten. De kaart opent de opdrachtenlijst, gefilterd op die meldingen. De bel geeft een melding
  voor elke nieuwe.
- Op de pagina van de opdracht zegt een kaart wie hem meldde en wanneer, en wat voor storing de
  klant koos; de foto's die hij meestuurde staan op de fotokaart van de pagina (zie
  [Foto's bij een opdracht](/wiki/orders/photos)). Bovenaan de pagina staan twee knoppen:
  - **Accepteren.** De opdracht krijgt de status Nieuw. Of vul een monteur, een dag en een tijd in,
    dan is hij meteen ingepland, alsof hij in dezelfde stap werd ingepland.
  - **Afwijzen.** Een reden is verplicht. De opdracht wordt geannuleerd en de klant leest de reden.
- Is er beslist, dan zegt de kaart wat er besloten is en door wie.

Elke kantoormedewerker kan beslissen, net als bij inplannen. Opdrachten die op kantoor worden gemaakt,
wachten nooit: die beginnen met de status Nieuw.

## Het voorstel van de planningsassistent

Zolang een melding wacht, toont de kaart ook het **voorstel van de planningsassistent**: hoe urgent
hij is en vóór wanneer iemand moet reageren (spoed binnen 4 uur, hoog binnen 24, normaal binnen 5
dagen, laag binnen 14), waarom, een waarschuwing **bel de klant direct** als het onveilig klinkt,
meldingen op dezelfde unit uit de afgelopen 72 uur, en een monteur met een dag en een tijd. Met een
Claude-API-sleutel schrijft hij ook een briefing voor de monteur, een inschatting en de onderdelen om
mee te nemen; zonder sleutel bepalen trefwoorden alleen de urgentie. **Voorstel overnemen** vult het
acceptatievenster in met die monteur en dat tijdslot. De planner beslist nog steeds: er verandert
niets tot hij accepteert.

De klant ziet er ook iets van: op de pagina van zijn melding in het portaal staat, zolang die wacht,
een kaart dat hij is ontvangen, hoe urgent de assistent hem inschat en vóór wanneer iemand reageert,
en, als de assistent zou bellen, dat er gebeld wordt. Niet de reden, de monteur of de briefing.

## Zolang er niet beslist is, is het geen werk

Een te accepteren opdracht blijft bewust buiten alles wat werk telt of plant:

- hij staat niet op de planning en niet bij Nog in te plannen;
- hij legt geen voorraad vast, en krijgt geen checklists;
- hij kan geen monteur of planning krijgen, en ook geen status met de hand, en hij kan niet worden
  bewerkt (de server weigert met "accepteer eerst");
- hij _kan_ wel worden verwijderd;
- bij een servicecontract loopt de reactietijd al vanaf het moment van de melding, niet vanaf de
  acceptatie: het wachten van de klant telt mee.

<TryIt as="customer" />

<HowItWorks />

**Het aanmaken.** Het formulier `reportBreakdown` van het portaal controleert of het apparaat er een
is dat het klantcontact ziet, en roept dan `reportOrder()` aan. Die zet eerst de foto's in de
foto-opslag (`withStoredPhotos()`, met de grenzen van
[Foto's bij een opdracht](/wiki/orders/photos)), buiten de transactie, want op Cloudflare houdt een
transactie elk ander verzoek op. Daarna roept hij in een transactie `requestOrder(tx, draft)` aan. Dat is
`createOrders()` (gecontroleerd, genummerd, gelogd als aangemaakt, door het klantcontact) met de
status `awaiting_acceptance`, plus een rij in `order_request` die bijhoudt wie hem meldde
(`reporterName`) en het soort storing (`fault`) en, later, wie besliste, wanneer en waarom. Elke
foto krijgt een rij in `order_photo`, gelogd als aangemaakt bij de opdracht. Mislukt de transactie,
dan verwijdert hij de opgeslagen foto's weer.

**Geen open werk.** `openOrderStatuses` bevat `awaiting_acceptance` niet; `pendingOrderStatuses`,
de klantweergave van wat nog gedaan moet worden, wel. `holdsStock()` van de materialenmodule en
`waitingStatuses` van de contractenmodule (`src/modules/contracts/coverage.ts`) bepalen de regels
voor voorraad en reactietijd hierboven.

**Beslissen.** Beide knoppen roepen `transitionOrder()` aan, de enige manier om een status te
wijzigen (zie [hoe een opdracht door zijn statussen gaat](/wiki/orders/lifecycle)):

- `accept`: van Nieuw (te accepteren) naar Nieuw, gelogd als _geaccepteerd_. Met een planning roept hij
  daarna in dezelfde transactie het werkwoord `plan` aan (gelogd als _ingepland_).
- `reject`: naar Geannuleerd, gelogd als _afgewezen_, met de reden als notitie bij de logregel.

Dat zijn `acceptReportedOrder` en `rejectReportedOrder`, met een gate voor elke kantoormedewerker
(`forMembers`): de toegangscontrole die vóór de functie op de server draait. Een opdracht waarover
al beslist is, wordt geweigerd.

**Het voorstel.** `triageReport(number)` verzamelt de melding, de units en hun laatste opdrachten.
Vaste code vindt de herhalingen (72 uur), de deadline en het tijdslot: de actieve monteurs, die met
het specialisme van de unit eerst, op de rustigste dag vóór de deadline (vandaag bij spoed). Pas dan,
als `ANTHROPIC_API_KEY` is gezet, leest Claude de melding als gegevens, met gestructureerde uitvoer,
en geeft de prioriteit, de reden, de briefing, de uren en de onderdelen; mislukt dat of is er geen
sleutel, dan antwoorden de trefwoordregels (`urgencyOf()`). Na een mislukte aanroep wordt Claude vijf minuten met rust gelaten, zodat niemand er intussen op wacht. De beoordeling kan opnieuw worden gebruikt. Voor elk voorstel kijkt de assistent opnieuw naar verlof, ziekte en afspraken, ook als de monteur als collega meegaat. Bij een toegewezen rit zijn ook de reistijd en de tijd tussen bezoeken bezet. Een bezoek krijgt twee uur en eindigt uiterlijk om 17.00 uur. De assistent controleert de beschikbaarheid opnieuw bij het goedkeuren van een reeks voorstellen.

**De telling.** `awaitingAcceptance(organizationId)` telt de opdrachten voor de badge in het menu.

- <SourceLink path="src/lib/orders/server/acceptance.ts" line={27}><code>requestOrder()</code></SourceLink>
- <SourceLink path="src/routes/(mobile)/(customer)/portal/customer.remote.ts" line={271}><code>reportBreakdown</code></SourceLink>
- <SourceLink path="src/lib/orders/detail/acceptance.remote.ts" line={39}><code>acceptReportedOrder</code></SourceLink>
  en <SourceLink path="src/lib/orders/detail/acceptance.remote.ts" line={65}><code>rejectReportedOrder</code></SourceLink>
- <SourceLink path="src/lib/server/db/schema/orders.ts" line={374} symbol="orderRequest"><code>order_request</code></SourceLink>
- <SourceLink path="src/lib/orders/server/acceptance.ts" line={88}><code>reportOrder()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/triage.ts" line={441}><code>triageReport()</code></SourceLink>

<DocsPointer doc="docs/agents/orders.md" section="Orders awaiting acceptance" />
