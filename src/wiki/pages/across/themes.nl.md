---
title: Thema's
summary: Zeven uiterlijken voor de hele app, elk in licht en donker, gekozen in je eigen menu en onthouden in een cookie.
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import ThemeGallery from "#wiki/widgets/theme-gallery/theme-gallery.svelte";
</script>

Fieldworks kan eruitzien als zeven verschillende producten. Iedereen kiest een thema en een modus in
het eigen menu, onder aan de zijbalk (in de portalen en op de inlogpagina in de kopbalk): een thema,
en een modus, Licht, Donker of Systeem, dat de instelling van je apparaat volgt. De keuze wordt een jaar bewaard in een cookie,
dus bij je volgende bezoek is hij hetzelfde, en omdat de server de cookie leest, flitsen er geen
verkeerde kleuren voorbij terwijl de pagina laadt. Probeer ze op deze wiki: de kiezers in de kopbalk van deze pagina
veranderen hem ook.

- **Neutral** is shadcn-svelte zoals het geïnstalleerd wordt, zonder wijzigingen.
- **Harbor** is rustig en professioneel: koel leisteengrijs, een diep blauwgroen voor acties, een warm
  zandkleurig accent, IBM Plex Sans en zacht afgeronde hoeken.
- **Lagoon** is de standaard. Hij is strak en praktisch, naar de mockup voor de klant SHLTR: witte
  kaarten met dunne leisteengrijze randen en geen schaduwen op een koelgrijze pagina, blauwgroen als
  merkkleur, getinte statusbadges, het systeemlettertype en hoeken van 8px op zijn kaarten, knoppen
  en velden (zijn `--radius` is 0.625rem; die gebruiken de radius `md`, 0,8 daarvan).
- **Blueprint** is tekenpapier en marineblauwe inkt met een monospace lettertype, vierkante hoeken en
  onderbroken hulplijnen. De donkere modus is een echte blauwdruk: lichte lijnen op
  diepblauw.
- **Brutalist** is neo-brutalisme: crèmekleurig papier, dikke zwarte lijnen, harde verschoven
  schaduwen, schreeuwend geel en roze, labels in hoofdletters en knoppen die zich indrukken.
- **Sorbet** is licht en luchtig: hemelsblauw getinte lucht, koraal- en zonnegele accenten, het
  ronde lettertype Nunito, pilvormen en bedieningselementen die terugveren als je ze aanraakt. De
  donkere modus is een zomernacht.
- **Connect** is de uitstraling van een verbonden platform, voor white-label-demo's: middernachtblauw,
  een mintgroen accent, blauw, magenta en turquoise in de grafieken, strak en vet gezet Inter en
  panelen met haarlijnen. De donkere modus is zijn eigen register; licht houdt het navy voor tekst
  en zijbalk.

Elke kaart hieronder is de echte componentenset (knoppen, badges, een invoerveld, een schakelaar) in
dat thema, licht en donker naast elkaar:

<ThemeGallery />

Een thema verandert hoe iets eruitziet, nooit wat het betekent. Een status krijgt zijn kleur naar
zijn betekenis (klaar, aandacht nodig, nieuw, kritiek), met dezelfde tone tokens (de kleurvariabelen
per betekenis) in elk thema, dus "Afgerond" leest als goed nieuws, of de pagina nu een blauwdruk is
of een sorbet.

<HowItWorks />

Een thema is één bestand in `src/lib/themes/`, geregistreerd in <SourceLink path="src/lib/themes/built-in.ts" line={18} symbol="builtInThemes">built-in.ts</SourceLink>. De galerij hierboven
wordt gebouwd uit die lijst. De kiezers bieden de thema's aan die de `brand.json` van het merk noemt
(`themeNames`), dus een nieuw thema komt ook daarin. Een guard spec van de wiki (een test die de broncode leest) mislukt ook tot de `covers` van
een pagina het nieuwe thema noemt.

Een bestand heeft twee soorten styling:

- **CSS-variabelen**: kleuren, `--radius` en `--font-body`, met die in de donkere modus veranderen
  in `darkVars`. Ze worden geschreven in één stylesheet, afgebakend met `[data-theme="<name>"]`, met
  donker onder de class `.dark`, en daarom kan elk element een thema tonen, zoals de galerij doet.
- **Classes per onderdeel van een component**: Tailwind-classes per `data-slot` van een onderdeel
  (`button`, `card`, `badge`, en per waarde van een prop, zoals de `variant` en `size` van een
  knop). Een component vraagt `useTheme().classes("button", { variant, size })` en legt het
  resultaat over zijn eigen classes heen. Zo krijgt Brutalist zijn schaduwen en Sorbet zijn pilvormen,
  zonder dat een component van een van beide weet.
  Zie <SourceLink path="src/lib/themes/context.ts" line={21}>useTheme</SourceLink> en <SourceLink path="src/lib/themes/types.ts">het type Theme</SourceLink>.

De onderdelen die het toepassen:

1. `handleTheme` in `hooks.server.ts` leest de cookies `theme` en `mode` en zet `data-theme` en
   `data-mode` (en de class `dark`) op `<html>` in de eerste byte van het antwoord. Daarom worden de
   pagina's van de wiki op de server gerenderd en niet vooraf gebouwd (prerendered).
2. `<ThemeProvider>` geeft de classes van het thema via context aan elk component, en houdt de
   attributen gelijk als je wisselt.
3. `setTheme` en `setMode` zijn `forAnyone`-commands: ze zetten de cookie en raken geen gegevens van
   een tenant (een organisatie in de app) aan, en daarom zijn ze met opzet openbaar.

Voer na het toevoegen of bijwerken van een component van shadcn-svelte `pnpm themes:sync` uit, zodat
de thema's zijn onderdelen kunnen stylen. Een ruwe paletkleur zoals `text-emerald-600` wordt
geweigerd door een guard (`state-colours.spec.ts`), omdat die er in elk thema hetzelfde uit zou
zien.

<DocsPointer doc="docs/agents/kit.md" section="Colours and themes" />
