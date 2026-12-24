---
title: Uren en verlof
summary: Bekijk je week, boek ander werk en laat kantoor weten wanneer je afwezig bent.
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## Je week

Open **Uren en verlof** boven je opdrachten in de app. Boek bezoeken op de opdracht zelf.
Kies voor scholing of werk in de werkplaats **Overig werk boeken**. Vul minuten of een begin-
en eindtijd in. Geef de reistijd apart op. Bij het wijzigen van de tijden blijft de geïmporteerde correctie behouden. Vul je in plaats daarvan minuten in, dan vervang je het gecorrigeerde totaal. Je kunt je eigen boekingen wijzigen of verwijderen.

De week begint op maandag. Werk, reistijd en betaalde afwezigheid tellen mee voor je contracturen.
Kantoor kan elke naam uitklappen en de week of kalendermaand downloaden als CSV. Beheerders kunnen ander werk, verlof en ziekte boeken en corrigeren. Bij het opslaan is verlof goedgekeurd. Het bestand vermeldt de duur in minuten.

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
