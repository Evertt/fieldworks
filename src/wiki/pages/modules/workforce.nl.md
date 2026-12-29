---
title: Uren en verlof
summary: Bekijk je week, boek ander werk en laat kantoor weten wanneer je afwezig bent.
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## Je week

Open de tab **Uren** in de app. Boek bezoeken op de opdracht zelf.
Kies voor scholing of werk in de werkplaats **Overig werk boeken**. Vul minuten of een begin-
en eindtijd in. Geef de reistijd apart op. Bij het wijzigen van de tijden blijft de geïmporteerde correctie behouden. Vul je in plaats daarvan minuten in, dan vervang je het gecorrigeerde totaal. Je kunt je eigen boekingen wijzigen of verwijderen.

De week begint op maandag. Werk, reistijd en betaalde afwezigheid tellen mee voor je contracturen.
Kantoor kan elke naam uitklappen en de week of kalendermaand downloaden als spreadsheet. Beheerders kunnen ander werk, verlof en ziekte boeken en corrigeren. Bij het opslaan is verlof goedgekeurd. Het bestand vermeldt de duur in minuten.

Per dag zie je eerst de bezoeken, ritten en taken met een begin- en eindtijd. Via het opdrachtnummer bekijk je het geboekte werk. Extra werk en correcties zitten al in het totaal van een bezoek. Onder **Zonder tijdstippen** staan boekingen met alleen een duur, betaalde afwezigheid en pauzes die al van de werktijd af zijn. Bij een rit zie je welke gegevens uit de opdracht komen en welke je hebt bevestigd.

Zit er minstens 15 minuten tussen twee boekingen met tijdstippen? Kies **Tijd invullen**. Met **Pauze** markeer je tijd die al buiten de werktijd valt. **Werkplaats**, **Onderdelen ophalen** en **Anders** tellen als werk. Controleer de tijden en sla op of kies Annuleren om de tijd open te laten. Met **Ongedaan maken** verwijder je de boeking en krijg je het vorige totaal terug. Controleer eerst overlappende boekingen en ritten zonder tijdstippen.

## Je reis corrigeren

Kies **Reis corrigeren** bij de heenrit of terugrit. Vul de werkelijke minuten, beide tijden of de afstand in. Laat een veld leeg om de waarde van de opdracht te houden. Vul nul in om voor dat veld niets te tellen. Je kunt je eigen ritten ook na ondertekening corrigeren. De werkbon, de kosten voor de klant en de factuur blijven gelijk.

Heb je een terugrit opgeslagen maar ben je rechtstreeks naar de volgende klant gereden? Kies **Terugrit niet gemaakt** en sla op. In Uren worden de tijd en afstand voor deze rit nul. Met **Opdrachtgegevens gebruiken** maak je de correctie ongedaan. Ben je wel teruggereden, laat de rit dan staan. Bij oudere bezoeken zonder opgegeven terugrit kun je de cijfers handmatig corrigeren.

Bij een **Bedrijfsrit** houdt een leeg veld de oorspronkelijke tijd of afstand die je tussen twee klanten hebt bevestigd. **Bedrijfsrit herstellen** zet na een correctie beide cijfers terug. De rit komt niet op de rekening van de klant. Als de bezoekdatum verandert, verhuist de rit mee. Wijst kantoor de registratie toe aan een andere monteur, dan blijft de rit in de uren van de oorspronkelijke bestuurder staan. Boek een tweede rit op dezelfde route die dag apart.

Kies voor een losse bedrijfsrit **Overig werk boeken** en vul alleen de reistijd of kilometers in. Verwijdert kantoor een bezoek, dan blijft je bevestigde rit bij die dag staan. Bij herstel van het bezoek wordt de rit weer gekoppeld en telt die één keer mee.

## Afwezigheid

Kies **Verlof aanvragen**, een verlofsoort en de eerste dag. Vul voor langer verlof ook de laatste
dag in. Vul voor een deel van één dag minuten in. Een hele werkdag telt voor een vijfde van het
weekcontract. Goedgekeurd betaald verlof gaat van je jaarsaldo af. Het weekend kost geen verlof. Rond de jaarwisseling gaat elke werkdag van het saldo van het bijbehorende jaar af.

Zolang je op goedkeuring wacht kun je de aanvraag zelf intrekken. Beheerders krijgen een melding. Alleen zij kunnen
de aanvraag goedkeuren of afwijzen. Kijk bij de bel voor het besluit en op de pagina voor de reden.
Kies **Ziek melden** op je eerste ziektedag en **Vandaag weer beter** zodra je weer aan het werk gaat.
De [planning](/wiki/modules/schedule) toont afwezigheid en waarschuwt bij het plannen van een bezoek.

Alleen jij en de beheerders zien waarom je afwezig bent, hoelang en hoeveel verlof je nog hebt.
Anderen op kantoor zien dat je op een dag afwezig bent, en verder niets.

## Instellingen

Beheerders onderhouden projecten, verlofsoorten, weekuren en het aantal betaalde verlofuren per jaar.
Archiveer een optie om de historie te bewaren. Zonder contract geldt een werkweek van 40 uur en
een beginsaldo van nul verlofuren.

<HowItWorks />

## Hoe de optelling werkt

De weekstaat leest je bezoeken uit `order_time`. Na een andere toewijzing zie je nog steeds je uren,
ook als het opdrachtnummer verborgen is. Ziekte telt tot en met vandaag, uiterlijk tot de dag vóór je
betermelding. Meld je je op dezelfde dag ziek en beter, dan telt die dag als ziektedag. Bij overlap krijgt verlof voorrang.

<DocsPointer doc="docs/agents/modules.md" section="Workforce" />
