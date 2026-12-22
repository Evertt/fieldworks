---
title: Ongedaan maken
summary: Wat je op kantoor ongedaan kunt maken en hoelang, waarom sommige wijzigingen definitief zijn, en hoe een verwijderd record terugkomt.
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
	import UndoPlayground from "#wiki/widgets/undo/undo-playground.svelte";
	import UndoTimeline from "#wiki/widgets/undo/undo-timeline.svelte";
</script>

Een vergissing is zo gemaakt: de verkeerde status gekozen in een lijst, een kaart op de verkeerde
dag gezet, veertig opdrachten bij de verkeerde monteur. Op kantoor gaat zo'n wijziging meteen in, en
in de melding die dan verschijnt, staat 30 seconden lang de knop **Ongedaan maken**. Een ring op de
knop loopt leeg met de tijd die je nog hebt.

## Wat je ongedaan kunt maken

| Je…                                                                                                                  | Dit komt terug                                                   |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| wijzigt de status van een of meer opdrachten in de lijst                                                             | de status, de afrondingsdatum en de voorraad die erbij hoort     |
| wijst opdrachten vanuit de lijst toe aan een monteur, of aan niemand                                                 | de monteur die elke opdracht had                                 |
| plant of verplaatst een opdracht op de [planning](/wiki/modules/schedule)                                            | de monteur, datum, tijd en status, ook als er nog geen datum was |
| wijzigt de status van apparaten vanuit de lijst                                                                      | de status die elk apparaat had                                   |
| verwijdert een opdracht of een apparaat                                                                              | het record, met alles wat ermee werd verwijderd                  |
| verwijdert een klant, een monteur, een servicecontract, een materiaal, of een categorie van apparaten of van de shop | het record, met alles wat ermee werd verwijderd                  |

Verwijder je één opdracht of één apparaat op zijn eigen pagina, dan vraagt de app niet eerst of je
het zeker weet: je kunt het toch terugdraaien. Verwijder je vanuit een lijst, dan vraagt de app dat
nog wel, en ook bij een klant en de andere soorten in de laatste rij.

## Hoe je iets ongedaan maakt

- **Klik op Ongedaan maken in de melding**, of druk op **Ctrl+Z** (**⌘Z** op een Mac). Die toetsen
  draaien je nieuwste wijziging terug waarvoor dat nog kan. Sta je in een veld, dan draaien ze terug
  wat je daar typte.
- **Sluit je de melding, dan is alleen de knop weg.** Ctrl+Z werkt de rest van de 30 seconden nog.
- **Je kunt gewoon doorwerken.** De knop blijft staan als je naar een andere pagina gaat, en na het
  herladen toont het kantoor hem opnieuw, voor de tijd die nog over is.
- **Een bulkactie draai je in haar geheel terug**, met één klik.
- **Opnieuw uitvoeren bestaat niet.** Wil je de wijziging toch, maak haar dan nog een keer.

Probeer het op een verzonnen opdracht. Geef hem een status en maak dat ongedaan, laat je collega hem
tussendoor wijzigen, of maak er een opdracht van die de klant heeft gemeld.

<UndoPlayground />

## Wat je niet ongedaan kunt maken

Sommige wijzigingen zijn meteen definitief. Wijzig je veel records tegelijk, dan geldt de knop voor
de records waarbij het kan. De melding zegt hoeveel dat er zijn, en waarom het bij de andere niet
kan.

- **De status of de geplande datum van een opdracht die een klant heeft gemeld.** De klant krijgt
  over zulke wijzigingen een mail, en die haal je niet terug. Een andere monteur kiezen kun je wel
  terugdraaien, in de lijst en op het bord, zolang de status en de tijd gelijk blijven: daarover
  krijgt de klant geen mail.
- **Wat je opslaat in het formulier van een record**: een nieuw record, of een bewerking. Bewerk het
  dan nog een keer.
- **Een melding van een klant accepteren of afwijzen, en factureren.**
- **Een onderdeel van een record verwijderen**, zoals een vestiging, een document of een foto.
- **Wat monteurs en klanten in hun portaal doen.**
- **Een wijziging die er nog een in gang zette.** Staat er meer in het log dan de wijziging zelf,
  dan krijg je de knop niet, want die zou maar de helft terugzetten.

Op een heel drukke server kan ook een bulkactie de knop missen: wacht ze langer dan 30 seconden
voordat ze begint, dan is de tijd al om als de melding verschijnt.

## Wanneer het wordt geweigerd

Een nieuwere wijziging wordt nooit overschreven. Kan een record niet terug, dan zegt de app waarom
en blijft het zoals het is. Bij een bulkactie wordt dat record overgeslagen, en gaan de andere wel
terug.

- **Iemand heeft het record intussen gewijzigd**, ook als dat een ander veld was: "Sindsdien
  gewijzigd door Anouk de Vries". Dat kun je ook zelf zijn. Maak dan eerst je nieuwere wijziging
  ongedaan; daarna pas de oudere. Bij een opdracht telt een wijziging van de regels of de checklists
  ook mee, maar een notitie of een foto niet.
- **Er ontbreekt iets wat nodig is**: de monteur is niet meer actief, of de voorraad die de opdracht
  had, is ergens anders gebruikt.
- **Een verwijderd record kan nergens meer naartoe**: de klant waar het bij hoorde is ook
  verwijderd, of een ander apparaat heeft het serienummer gekregen, of een andere categorie de naam.
- **Er is intussen een module aan- of uitgezet.**
- **De tijd is om**, of het is niet jouw wijziging. Je kunt alleen die van jezelf terugdraaien.

Een conceptfactuur houdt je niet tegen. Heeft een collega je afgeronde opdracht op een concept
gezet, dan kun je "afgerond" nog steeds ongedaan maken. Die factuur versturen wordt daarna
geweigerd, met het nummer van de opdracht erbij.

## Als een verwijderd record terugkomt

Je krijgt het record zelf terug, geen nieuw exemplaar: een opdracht houdt zijn nummer, regels,
notities, foto's en aftekening, een apparaat zijn documenten en de QR-code op het label, en een
klant zijn vestigingen en de portaaltoegang van zijn contactpersonen. Ook wat de modules erover
bijhielden, is er weer. Een opdracht neemt zijn materialen opnieuw uit de voorraad; is er te weinig
over, dan wordt het geweigerd.

Wat alleen een formulier controleert, wordt niet opnieuw gecontroleerd. Stel, je verwijdert een
servicecontract, maakt een nieuw contract voor hetzelfde apparaat, en maakt het verwijderen dan
ongedaan: beide contracten dekken dat apparaat, en dat had het formulier geweigerd. Pas er dan zelf
een aan.

Je blijft op de pagina waar je bent. Is er één record teruggekomen, dan staat er in de melding een
link om het te openen.

De bestanden van een verwijderd record, zoals foto's en documenten, worden niet meteen gewist.
Daardoor kunnen ze mee terugkomen. Kan het record niet meer terug, dan ruimt de dagelijkse
opschoning ze op, meestal de eerstvolgende keer. Een bestand van nog geen dag oud blijft een keer
langer staan.

## Wat anderen zien

Een wijziging geldt meteen, voor iedereen, en het terugdraaien ervan ook. De geschiedenis van het
record houdt beide: de wijziging met "Ongedaan gemaakt" erbij, en daarna het terugdraaien zelf.
Stond er een bericht over de wijziging in de bel, dan verdwijnt dat.

<TryIt as="planner" />

<HowItWorks />

**Een operation per wijziging.** Elke wijziging die je ongedaan kunt maken, is een operation,
gemaakt met `defineOperation()`: een naam, een `apply` en een `undo`. `apply` voert de wijziging uit
met dezelfde code als elke andere aanroeper, en geeft de stand terug waar het record weer naartoe
moet, of de reden waarom de wijziging definitief is. De lijst staat in <SourceLink path="src/lib/server/undo/operations.ts" line={5}>operations</SourceLink>.

**Uitvoeren.** `runOperation()` voert `apply` uit in een transactie en slaat daarin ook een
`undo_step` op: de naam van de operation, de oude stand, en de logregel van de wijziging. Het
antwoord is een aanbod met een willekeurig token; de stappen van een bulkactie delen er één. Kwam er
behalve de regel van de wijziging nog iets in het log, dan wordt er geen stap opgeslagen en is de
wijziging definitief. Zie <SourceLink path="src/lib/server/undo/run.ts" line={95}>runOperation</SourceLink>.

**De melding** telt de 30 seconden vanaf het moment dat ze de wijziging verstuurde. Bij een trage
verbinding is de knop dus eerder te vroeg weg dan te laat. Bij het laden vraagt de shell van het
kantoor (de schil om de pagina's) wat er nog openstaat; zo overleeft de knop het herladen. Zie <SourceLink path="src/lib/components/undo/undo-toast.ts" line={245}>toastChange</SourceLink>
en <SourceLink path="src/routes/(app)/undo.remote.ts" line={53}>getOpenOffers</SourceLink>.

**Terugdraaien.** Het command `undo` geeft het token aan `undoToken()`, dat de stappen terugzet, de
nieuwste eerst, elk in een eigen transactie. Een stap is alleen voor de gebruiker die hem maakte, in
zijn eigen tenant (organisatie), en met dezelfde modules aan. De logregel van de wijziging moet nog
de nieuwste van het record zijn; wat ongedaan is gemaakt, telt daarbij niet mee. Dan draait de
`undo` van de operation, krijgt de regel een `undoneAt`, en komt er een regel `undone` in het log.
Zie <SourceLink path="src/lib/server/undo/undo.ts" line={92}>undoToken</SourceLink> en <SourceLink path="src/lib/server/activity/version.ts" line={152}>newestEntry</SourceLink>.

**Opdrachten.** Status, monteur en afspraak gaan samen terug, via `restoreDecision()`. Dat mailt
niemand. Zie <SourceLink path="src/lib/orders/server/operations.ts" line={45}>orderStatus</SourceLink>
en <SourceLink path="src/lib/orders/server/lifecycle.ts" line={108}>restoreDecision</SourceLink>.

**Verwijderen is echt verwijderen.** De rijen gaan meteen weg, dus geen enkele query hoeft verborgen
rijen over te slaan. Vlak daarvoor, in dezelfde transactie, volgt `captureRows()` de foreign keys,
en kopieert naar `deletion_row` alles wat meegaat of een verwijzing kwijtraakt, ook in de tabellen
van de modules. Bij het terugdraaien komen de rijen terug met de id's die ze hadden. Eén verband
komt niet terug: een opdracht geeft zijn voorraad terug vóór de kopie, dus zijn eerdere
voorraadmutaties verwijzen niet meer naar hem. Een verwijdering die met `defineRemoval()` is
gemaakt, krijgt dit vanzelf. Zie <SourceLink path="src/lib/server/undo/rows.ts" line={95}>captureRows</SourceLink>
en <SourceLink path="src/lib/server/records.ts" line={202}>defineRemoval</SourceLink>.

Verschuif het moment waarop je klik aankomt, en zie wat de server ermee doet.

<UndoTimeline />

**Opruimen.** Oude stappen en kopieën verdwijnen bij de volgende wijziging die ongedaan kan, of bij
de dagelijkse run. Die ruimt ook de bestanden op: alles ouder dan een dag waar geen rij en geen
bewaarde kopie nog naar verwijst. Zie <SourceLink path="src/lib/server/undo/rows.ts" line={224}>deleteOldDeletions</SourceLink>
en <SourceLink path="src/lib/server/files/stored.ts" line={133}>sweepFiles</SourceLink>.

**Live pagina's.** Het terugdraaien komt in het log zoals elke wijziging, dus de lijsten, de
planning en de cijfers op het dashboard volgen het via hun [feed](/wiki/across/live-updates). Een
pagina die haar records één keer leest, zoals een formulier waarin je een klant kiest, toont ze weer
als je haar opnieuw opent. De bel laat regels weg die ongedaan zijn gemaakt.

<DocsPointer doc="docs/agents/kit.md" section="Server code" />
