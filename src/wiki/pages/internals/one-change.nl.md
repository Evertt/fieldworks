---
title: Wat er gebeurt als je iets opslaat
summary: De weg van één wijziging, van het formulier langs de gate, de handler en de database tot bij iedereen die het record open heeft.
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import OneChange from "#wiki/widgets/one-change/one-change.svelte";
</script>

Elk formulier en elke knop in Fieldworks volgt dezelfde weg. Zo wordt elke wijziging gecontroleerd,
gelogd en getoond aan iedereen die het record open heeft, wie de pagina ook heeft geschreven.

Lees het diagram van boven naar beneden. Een gestippelde pijl is een antwoord, of nieuws dat vanzelf
volgt. Klik op een onderstreept woord om er meer over te lezen.

<OneChange />

Zegt er onderweg iets nee, dan wordt er niets opgeslagen: de gate weigert voordat de handler draait,
en een handler die weigert, draait zijn hele transactie terug.

<HowItWorks />

- **De gate** is de set waarmee een remote function is gemaakt. Zie
  [Gates voor remote functions](/wiki/internals/gates).
- **Het record** wordt binnen de organisatie opgezocht, en de
  [access registry](/wiki/internals/permissions) zegt of deze persoon het mag wijzigen.
- **De wijziging en haar regel in het log** delen één `db.transaction`. `recordActivity()` schrijft de
  regel na de wijziging, dus een teruggedraaide wijziging logt niets. Zie
  [Activiteitenlog](/wiki/across/activity-log).
- **De aankondiging** wacht tot alles is doorgevoerd. De feed van elke shell geeft die door aan de
  tabbladen die het mogen horen. Zie [Live updates](/wiki/across/live-updates).
- **Mail en andere aanroepen naar buiten** wachten daar ook op: een transactie houdt de verzoeken van
  alle anderen op. Zie <SourceLink path="src/lib/server/db/serialize.ts" />.

<DocsPointer doc="docs/agents/tenancy.md" />
