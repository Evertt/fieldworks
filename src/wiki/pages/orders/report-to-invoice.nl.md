---
title: Van melding tot factuur
summary: De belangrijkste werkstroom, stap voor stap, langs de klant, het kantoor en de monteur.
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
	import ReportToInvoice from "#wiki/widgets/report-to-invoice/report-to-invoice.svelte";
</script>

Er gaat iets stuk op de vestiging van een klant. Dit is de hele weg van de melding tot de factuur,
langs de drie plekken waar mensen werken.

Lees het diagram van boven naar beneden. Een gestippelde pijl is nieuws dat de server zelf stuurt,
zodat niemand hoeft te bellen om te vragen hoe het ervoor staat. Klik op een onderstreept woord om te
lezen wat het is.

<ReportToInvoice />

Niet elke opdracht doorloopt elke stap. Het kantoor kan zelf een opdracht maken, en dan begint die bij
het plannen. Een monteur die er al is, kan starten zonder "Onderweg". En het kantoor kan een status met
de hand geven: zie [De levenscyclus van een opdracht](/wiki/orders/lifecycle) voor elke stap die er is.

## Wie doet wat

- **De klant** meldt, volgt en tekent voor het werk. Zie
  [Te accepteren opdrachten](/wiki/orders/awaiting-acceptance).
- **Het kantoor** beslist, plant, controleert het afgeronde werk en verstuurt de factuur. Zie
  [Facturatie](/wiki/modules/invoices).
- **De monteur** doet het werk en legt het vast op de telefoon. Zie
  [Het werkverslag](/wiki/orders/work-record).

<TryIt as="customer" />

<HowItWorks />

Elke stap die de opdracht verder brengt, is een werkwoord in één tabel, waar de knoppen en de server
allebei naar kijken: <SourceLink path="src/lib/orders/lifecycle.ts" />. Ook wat een klant te horen
krijgt, wordt op één plek bepaald, nadat de wijziging is opgeslagen:
<SourceLink path="src/lib/orders/server/lifecycle.ts" />.
