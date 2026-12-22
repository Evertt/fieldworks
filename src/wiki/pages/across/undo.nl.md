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
in de melding die dan verschijnt, staat maximaal 30 seconden de knop **Ongedaan maken**. Een ring op
de knop loopt leeg met de tijd die je nog hebt.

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
- **Sluit je de melding, dan is alleen de knop weg.** Ctrl+Z werkt tot de tijd om is.
- **Je kunt gewoon doorwerken.** De knop blijft staan als je naar een andere pagina gaat. Na het
  herladen zie je de knop opnieuw zolang er nog tijd is.
- **Een bulkactie draai je met één klik terug.** Records die niet terug kunnen, worden overgeslagen.
- **Een knop Opnieuw is er niet.** Wil je de wijziging toch, voer die dan opnieuw uit.

Probeer het op een verzonnen opdracht. Geef hem een status en maak dat ongedaan, laat je collega hem
tussendoor wijzigen, of maak er een opdracht van die de klant heeft gemeld.

<UndoPlayground />

## Wat je niet ongedaan kunt maken

Sommige wijzigingen zijn meteen definitief. Wijzig je veel records tegelijk, dan geldt de knop voor
de records waarbij het kan. De melding zegt hoeveel dat er zijn, en waarom het bij de andere niet
kan.

- **Een nieuwe status, datum of tijd voor een opdracht die een klant heeft gemeld.** De klant kan
  daar een mail over krijgen, dus voor de app zijn ze definitief. Een andere monteur kiezen kun je
  wel terugdraaien, zolang de status, datum en tijd gelijk blijven.
- **Wat je opslaat in het formulier van een record**: een nieuw record, of een bewerking. Bewerk het
  dan nog een keer.
- **Een melding van een klant accepteren of afwijzen, en factureren.**
- **Een onderdeel van een record verwijderen**, zoals een vestiging, een document of een foto.
- **Wat monteurs en klanten in hun portaal doen.**
- **Een wijziging die er nog een in gang zette.** Staat er meer in het log dan de wijziging zelf,
  dan krijg je de knop niet, want die zou maar de helft terugzetten.

Op een heel drukke server kan ook een bulkactie de knop missen: moet die langer dan 30 seconden
wachten voordat hij begint, dan is de tijd al om als de melding verschijnt.

## Wanneer het wordt geweigerd

Een nieuwere wijziging wordt nooit overschreven. Kan een record niet terug, dan blijft het zoals het
is. De melding zegt waarom, of alleen dat het niet kan. Bij een bulkactie wordt dat record
overgeslagen, en gaan de andere wel terug.

- **Iemand heeft het record intussen gewijzigd**, ook als dat een ander veld was: "Sindsdien
  gewijzigd door Anouk de Vries". Dat kun je ook zelf zijn. Maak dan eerst je nieuwere wijziging
  ongedaan; daarna pas de oudere. Bij een opdracht telt een wijziging van de regels of de checklists
  ook mee, maar een notitie of een foto niet.
- **Er ontbreekt iets wat nodig is**: de monteur is niet meer actief, of de voorraad die de opdracht
  had, is ergens anders gebruikt.
- **Een verwijderd record kan nergens meer naartoe**: de klant waar het bij hoorde is ook
  verwijderd, of een ander apparaat heeft het serienummer gekregen, of een andere categorie de naam.
- **Er staan andere modules aan dan toen je de wijziging deed**, of je mag het record niet meer
  wijzigen.
- **De tijd is om**, of het is niet jouw wijziging. Je kunt alleen die van jezelf terugdraaien.

Een conceptfactuur houdt je niet tegen. Heeft een collega je afgeronde opdracht op een concept
gezet, dan kun je "afgerond" nog steeds ongedaan maken. Die factuur versturen wordt daarna
geweigerd, met het nummer van de opdracht erbij.

## Onlangs verwijderd

Ga naar **Organisatie-instellingen → Onlangs verwijderd**. Als eigenaar of beheerder kun je hier
30 dagen lang opdrachten, apparaten, klanten, monteurs, contracten, materialen en categorieën van
apparaten of de shop terugzetten. Dat kan ook als een collega ze heeft verwijderd.
Een foto die je los hebt verwijderd, staat er niet bij.
Staat een module uit, dan zie je de records van die module pas weer als je hem aanzet.

Zoek op naam of filter op soort. Je ziet wanneer het record is verwijderd, door wie (als dat nog
bekend is) en tot wanneer je het kunt terugzetten. Kies **Terugzetten** bij een record of vink er
meerdere aan. Je hoeft niets te bevestigen. Komt er één record terug, dan staat er een link in de
melding.

In de eerste 30 seconden kun je kiezen. Zet je het record hier terug, dan vervalt **Ongedaan
maken**. Gebruik je die knop eerst, dan verdwijnt het record uit de lijst.

Een opdracht houdt zijn nummer, regels, notities, foto's en ondertekening. Bij een apparaat werken
de QR-code en de links naar de documenten weer. Bij een klant komen de vestigingen terug. Contactpersonen
met een bestaand account krijgen weer toegang tot het portaal. Zijn de opdracht en de monteur allebei
verwijderd? Zodra je beide hebt teruggezet, is de opdracht weer aan die monteur toegewezen.
De volgorde maakt daarbij niet uit. Heeft een dock intussen een andere deur gekregen, dan houdt het die.

**Als terugzetten niet lukt**, zie je waarom. De andere aangevinkte records kunnen wel terugkomen.

- Is de klant van een apparaat ook verwijderd? Zet eerst de klant terug of vink beide aan. De app
  begint met wat het laatst is verwijderd. Is de klant definitief weg, dan kan het apparaat niet terug.
- Een serienummer kan alweer in gebruik zijn. Staat Materialen aan, dan moet er nu genoeg
  voorraad zijn voor de opdracht. Staat Contracten aan, dan mogen twee contracten niet op dezelfde
  dag hetzelfde apparaat dekken. **Ongedaan maken** controleert dit ook.
- Soms past een oud record na een wijziging in de app niet meer in de database.

**Als er iets ontbreekt**, noemt de melding het record dat onvolledig terugkwam. Zo komt een
contract terug zonder een apparaat dat definitief weg is of nu van een andere klant is.
**Ongedaan maken** weigert dan het hele contract. Een eigenaar of beheerder kan hier de rest
nog terugzetten. Is de monteur definitief weg, dan kun je de opdracht op beide manieren
terughalen. De opdracht heeft dan geen monteur meer.

**Definitief verwijderen** vraagt om bevestiging. Controleer de naam of het aantal aangevinkte
records. Daarna kan niemand ze meer terugzetten. Na 30 dagen vervalt die mogelijkheid vanzelf.
In beide gevallen verdwijnen de bijbehorende foto's en documenten binnen twee dagen, tenzij ze
nog ergens anders in gebruik zijn.

Ook de klantenservice kan records terugzetten of definitief verwijderen. De medewerker moet een
reden opgeven. In het log van je organisatie zie je wie het deed en waarom.

## Wat anderen zien

Een wijziging geldt meteen, voor iedereen, en het terugdraaien ervan ook. De geschiedenis van het
record houdt beide: de wijziging met "Ongedaan gemaakt" erbij, en daarna het terugdraaien zelf.
Stond er een bericht over de wijziging in de bel, dan verdwijnt dat.

Een open lijst volgt de wijzigingen van haar eigen soort record. Voor andere cijfers moet je de
pagina soms opnieuw openen, zoals voor de voorraad in de lijst met materialen nadat je een wijziging
van een opdracht hebt teruggedraaid.

<TryIt as="planner" />

<HowItWorks />

**Een operation per wijziging.** Elke wijziging die je ongedaan kunt maken, is een operation,
gemaakt met `defineOperation()`: een naam, een `apply` en een `undo`. `apply` voert de wijziging uit
met dezelfde code als elke andere aanroeper, en geeft de stand terug waar het record weer naartoe
moet, of de reden waarom de wijziging definitief is. De lijst staat in <SourceLink path="src/lib/server/undo/operations.ts" line={5}>operations</SourceLink>.

**Uitvoeren.** `runOperation()` voert `apply` uit in een transactie. Kan de gebruiker de wijziging
ongedaan maken, dan bewaart `undo_step` de naam van de operation, de vorige toestand en de
logregel. De stappen van een bulkactie delen één willekeurig token. Komen er bij een wijziging
extra logregels, dan vervalt het aanbod. Een verwijderd record blijft wel 30 dagen bewaard.
Zie <SourceLink path="src/lib/server/undo/run.ts" line={95}>runOperation</SourceLink>.

**De melding.** Het aanbod van de server eindigt 30 seconden nadat de wijziging is gemaakt, of nadat
de bulkactie is afgelopen. De browser telt vanaf het moment dat hij het verzoek verstuurde, dus de
tijd dat het op zijn beurt wachtte of onderweg was, gaat eraf. Bij het laden vraagt de shell van het kantoor
(de schil om de pagina's) wat er nog openstaat; zo overleeft de knop het herladen. Zie <SourceLink path="src/lib/components/undo/undo-toast.ts" line={240}>toastChange</SourceLink>
en <SourceLink path="src/routes/(app)/undo.remote.ts" line={53}>getOpenOffers</SourceLink>.

**Terugdraaien.** Het command `undo` geeft het token aan `undoToken()`, dat de stappen terugzet, de
nieuwste eerst, elk in een eigen transactie. Een stap is alleen voor de gebruiker die hem maakte, in
zijn eigen tenant (organisatie), met dezelfde modules aan, en zolang hij dat soort record nog mag
wijzigen. De logregel van de wijziging moet nog de nieuwste van het record zijn; wat ongedaan is
gemaakt, telt daarbij niet mee. Dan draait de `undo` van de operation, krijgt de regel een
`undoneAt`, en komt er een regel `undone` in het log. Zie <SourceLink path="src/lib/server/undo/undo.ts" line={63}>undoToken</SourceLink>
en <SourceLink path="src/lib/server/activity/version.ts" line={152}>newestEntry</SourceLink>.

**Opdrachten.** Status, monteur en afspraak gaan samen terug, via `restoreDecision()`. Dat mailt
niemand. Zie <SourceLink path="src/lib/orders/server/operations.ts" line={45}>orderStatus</SourceLink>
en <SourceLink path="src/lib/orders/server/lifecycle.ts" line={108}>restoreDecision</SourceLink>.

**Verwijderen is echt verwijderen.** De rijen gaan meteen weg, dus geen enkele query hoeft verborgen
rijen over te slaan. Vlak daarvoor, in dezelfde transactie, volgt `captureRows()` de foreign keys,
en kopieert naar `deletion_row` alles wat meegaat of een verwijzing kwijtraakt, ook in de tabellen
van de modules. Bij het terugdraaien komen de rijen terug met de id's die ze hadden, en records die
bleven staan, verwijzen er weer naar, tenzij ze intussen een andere verwijzing hebben. Een opdracht
geeft zijn voorraad terug vóór de kopie, dus zijn eerdere voorraadmutaties blijven los van hem. Een
verwijdering die met `defineRemoval()` is gemaakt, krijgt dit vanzelf. Zie <SourceLink path="src/lib/server/undo/rows.ts" line={122}>captureRows</SourceLink>
en <SourceLink path="src/lib/server/records.ts" line={202}>defineRemoval</SourceLink>.

**Terugzetten.** Bij de verwijdering legt `deletion` de operation en de eindtijd `keptUntil` vast.
De pagina gebruikt `forManagers`. Zowel <SourceLink path="src/lib/server/undo/restore.ts" line={138}>restoreDeletion</SourceLink>
als <SourceLink path="src/lib/server/undo/restore.ts" line={168}>eraseDeletion</SourceLink>
verbruikt de bewaarde kopie en daarmee ook de kans om de verwijdering ongedaan te maken.
Elk record heeft een eigen transactie. Lukt het niet, dan blijft de kopie staan.
De klantenservice voert dezelfde acties uit in de gekozen organisatie met de verplichte reden als `note`.

**Twee verwijderingen.** Wijst een optionele verwijzing naar een record dat ook is verwijderd?
Dan bewaart <SourceLink path="src/lib/server/undo/rows.ts" line={345}>restoreRows</SourceLink>
de verwijzing bij die andere verwijdering. Zodra ook dat record terugkomt, wordt de koppeling
hersteld. Staat de eerste rij intussen zelf weer bij de verwijderde records, dan wordt de
bewaarde rij bijgewerkt. Een nieuwere koppeling blijft staan.

**Controle voor het vastleggen.** Ook Ongedaan maken gebruikt
<SourceLink path="src/lib/server/undo/restore.ts" line={53}>putBack</SourceLink>.
Na het terugzetten mogen actieve modules via
<SourceLink path="src/lib/undo/extensions.ts" line={24}>restoring</SourceLink>
de transactie nog tegenhouden. Zo controleren ze de regels uit het formulier voor overlappende
contracten en dubbele materiaalnamen.

Verschuif het moment waarop je klik aankomt, geteld vanaf de wijziging, en zie wat de server ermee
doet.

<UndoTimeline />

**Opruimen.** Verlopen stappen en kopieën verdwijnen bij de volgende wijziging die ongedaan kan, of bij
de dagelijkse run. Die ruimt ook de bestanden op: alles ouder dan een dag waar geen rij en geen
bewaarde kopie nog naar verwijst. Zie <SourceLink path="src/lib/server/undo/rows.ts" line={398}>deleteOldDeletions</SourceLink>
en <SourceLink path="src/lib/server/files/stored.ts" line={133}>sweepFiles</SourceLink>.

**Live pagina's.** Ook terugzetten en definitief verwijderen gaan mee op de
[feed](/wiki/across/live-updates). Een lijst luistert naar haar eigen type record, de planning naar
wat er op het bord staat, en de eigen cijfers van het dashboard naar alles. Een pagina die haar
records één keer leest, zoals een formulier waarin je een klant kiest, toont ze weer als je die
opnieuw opent. De bel laat regels weg die ongedaan zijn gemaakt.

<DocsPointer doc="docs/agents/kit.md" section="Server code" />
