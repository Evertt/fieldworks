---
title: Planning
summary: Het planbord dat zegt wie welke opdracht doet, en wanneer, per week, maand en dag.
---

<script>
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import SourceLink from "#wiki/parts/source-link.svelte";
  import TryIt from "#wiki/parts/try-it.svelte";
</script>

In de planning maakt een planner van open opdrachten een plan. Het menu-item staat in de zijbalk
direct na Opdrachten.

## Wat de module toevoegt

- **Het weekbord.** Een raster met monteurs en dagen, met de opdrachten van de week als kaarten.
  Ernaast staat **Nog in te plannen**: de open opdrachten zonder datum, de dringendste eerst (op
  prioriteit, dan op leeftijd). Op een smal scherm is het bord geen raster maar een lijst per dag.
- **Plannen met slepen.** Sleep een kaart uit Nog in te plannen naar de dag van een monteur, of van
  het ene vak naar het andere om hem te verplaatsen. De kaart verschuift meteen, en gaat terug met
  een bericht als de wijziging wordt geweigerd. Een ingeplande opdracht krijgt de tijd 09:00, tenzij
  je een andere kiest.
- **Plannen met een dialoog.** Elke kaart heeft ook **Inplannen…**, een dialoog met een monteur,
  een datum en een tijd, die de problemen van de opdracht bij de velden toont. Op een smal scherm,
  waar je kaarten niet kunt slepen, plan je zo. De pagina van een opdracht opent dezelfde dialoog,
  met **Inplannen** of **Verplaatsen**.
- **Klussen van meerdere dagen.** Vul in de dialoog de laatste dag in, dan staat de klus op elk van die
  dagen op het bord ("dag 2 van 3"), in de maand, op de telefoon van de planner en in **Mijn werk** van
  de monteur. Sleep je een van de kaarten, dan verschuift de hele klus. Met **Dagen kiezen** op de
  opdrachtpagina zeg je op welke van die dagen elke monteur eraan werkt: alleen dan heeft hij hem, en
  op de andere dagen is hij vrij voor ander werk.
- **Ongedaan maken.** Na het slepen of de dialoog kun je de wijziging binnen 30 seconden
  [ongedaan maken](/wiki/across/undo) met de knop in de melding. De monteur, de datum, de tijd en de
  status gaan dan terug, dus een opdracht uit Nog in te plannen komt daar weer te staan. Heeft een
  klant de opdracht gemeld, dan is een nieuwe status, datum of tijd definitief, want de klant kan er
  een mail over krijgen; alleen een andere monteur kiezen kun je wel terugdraaien.
- **Maand- en dagweergave.** Wissel de weergave tussen Week, Maand en Dag. De maand is een kalender
  met de opdrachten van elke dag, in kleur per soort opdracht met een legenda, en een link "+n meer"
  voor een volle dag. De dagweergave toont wie wat doet, en wanneer.
- **Overboekt.** Een monteur met meer dan drie opdrachten op een dag wordt als overboekt gemarkeerd.
- **Live.** Als iemand anders een opdracht inplant, een monteur er een afrondt of er een opdracht
  binnenkomt, ververst een open bord zichzelf.

Geannuleerde opdrachten staan niet op het bord. Een opdracht inplannen is de stap **plan** uit de
levenscyclus van de opdracht: een opdracht met de status Nieuw die een monteur krijgt, wordt
Ingepland, en een opdracht met een andere open status houdt zijn status. Wat inplannen elders in
gang zet, zoals voorraad van materialen die apart wordt gezet, gebeurt hier ook.

Met [Uren en verlof](/wiki/modules/workforce) zie je ook wie er afwezig is. Beheerders zien daarbij of het om ziekte of verlof gaat. Sleep je een opdracht naar een afwezige monteur, dan opent eerst het venster om de planning te beoordelen.

### Werkt samen met

Planning heeft niets nodig en verrijkt niets. [Ritten](/wiki/modules/trips) heeft Planning nodig.

<TryIt as="planner" />

Kies **Volgorde** bij een monteur met minstens twee open bezoeken op één dag. Verplaats de bezoeken omhoog of omlaag en sla op. De afspraaktijden blijven gelijk. Een collega kan een andere volgorde volgen. **Mijn werk** nummert de resterende bezoeken en biedt navigatie naar de eerste stop van vandaag als er een adres is.

<HowItWorks />

De tabel `schedule_stop` bewaart de volgorde per dag en monteur. De opdracht bepaalt wie toegang heeft. De app leest alleen de eigen volgorde via `portal.visitSequence`.

De dagen van een klus lopen van `scheduledFor` tot `scheduledUntil` van de opdracht (`jobSpan()`).
Iemands eigen dagen zijn rijen in `order_worker_days`, geteld vanaf de eerste dag van de klus, dus ze
schuiven mee. Queries over een dag gebruiken `plannedOn()`, en `crewOf()` met `crewOn()` zeggen
wie er dan is. `movedWindow()` is de ene regel om een klus te verplaatsen: die houdt het aantal dagen en de
eindtijd.

De gegevens van het bord komen uit twee queries in `schedule.remote.ts`. `getSchedule` geeft de
monteurs, de opdrachten die in de week van maandag tot zondag zijn ingepland en wat nog ingepland
moet worden; `getScheduleMonth` geeft de zes weken van een maand, die de server vastlegt zodat geen
request meer laadt. Elke opdracht wordt gekoppeld aan zijn klant en zijn eerste apparaat (met
hoeveel apparaten hij heeft), en de specialismen die bij zijn apparaten horen, zodat de dialoog de
monteurs die erbij passen als eerste kan tonen. Beide zijn beperkt tot de tenant, zoals elke andere
query.

Inplannen draait de operation `orderPlan` van de kern. Die wijzigt de opdracht met
`transitionOrder()` en het werkwoord `plan`, in een transactie, en bewaart hoe hij was om hem terug
te kunnen zetten. De operation weigert een opdracht die niet open is, en weigert bij een probleem
met de monteur of een voorraadtekort, net als het opdrachtformulier. De dialoog (`scheduleOrder`) is
een form; slepen (`moveOrder`) is een command (twee soorten remote functions, functies op de server
die een pagina direct aanroept). Na beide wordt de query van het bord ververst. `watchSchedule` is
een live query over de soorten gegevens die het bord toont (`order`, `engineer`, `customer`), die
bij elke wijziging een tijdstempel stuurt zodat een open pagina opnieuw leest. Zo volgt het bord ook
een wijziging die ongedaan is gemaakt: de melding vraagt zelf geen verversing van het bord. Het
slepen is van de client zelf: die voert de verplaatsing optimistisch uit en draait hem terug bij een
fout (`board-drag.svelte.ts`).

- <SourceLink path="src/modules/schedule/module.ts">module.ts</SourceLink>: het manifest, en <SourceLink path="src/modules/schedule">de map van de module</SourceLink>.
- <SourceLink path="src/modules/schedule/schedule.remote.ts" line={116}>getSchedule()</SourceLink> en <SourceLink path="src/modules/schedule/schedule.remote.ts" line={207}>moveOrder()</SourceLink>: de
  gegevens en de wijziging.
- <SourceLink path="src/lib/orders/server/operations.ts" line={111}>orderPlan</SourceLink>: de operation, en hoe die teruggaat.
- <SourceLink path="src/modules/schedule/board/board-drag.svelte.ts">board-drag.svelte.ts</SourceLink>:
  slepen.

<DocsPointer doc="docs/agents/modules.md" section="Modules" />
