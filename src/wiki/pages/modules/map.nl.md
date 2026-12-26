---
title: Kaart
summary: De bezoeken van de dag op een kaart, en waar monteurs het laatst waren als ze dat delen.
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

De kaart laat zien waar het werk van de dag is, zodat je meteen ziet wie waar in de buurt is. In de
zijbalk staat hij direct na Planning.

## De bezoeken van de dag

Elk bezoek dat die dag gepland is, is een speld bij de vestiging, in de kleur van de status van de
opdracht. Bezoeken op één vestiging delen een speld met hun aantal erop. Naast de kaart staat dezelfde
dag als lijst, per monteur, met onderaan de bezoeken waar nog niemand voor is ingepland. Kies een speld
om de bezoeken in de lijst te markeren, of **Tonen** bij een bezoek om de speld te vinden. Met de pijlen
ga je een dag terug of vooruit. Geannuleerde opdrachten staan er niet op.

Een opdracht op meerdere vestigingen staat bij de gekozen werklocatie, of anders bij die van het eerste
apparaat.

## Een vestiging op de kaart zetten

Staat een vestiging nog niet op de kaart, dan staat bij de bezoeken de knop **Op de kaart zetten**.
Verschuif de kaart tot het kruis op de juiste plek staat en kies **Hier is het**. Je begint in de buurt
van de plaats van de klant als daar al een andere vestiging op de kaart staat. Klopt een speld niet?
Kies hem en daarna **Speld verplaatsen**.

De plek hoort bij het adres: verandert het adres, dan gaat de vestiging van de kaart tot iemand haar
terugzet. Klanten die uit My24Service zijn overgezet, hebben de plekken die daar al bekend waren.

## Waar monteurs zijn

Op de kaart van vandaag is een rondje met initialen de plek waar een monteur het laatst was. Wijs het
aan of kies het om te lezen wie het is en hoe lang geleden.

Monteurs bepalen dit zelf. **Mijn werk** vraagt het één keer. Wie deelt, stuurt de locatie mee bij het
openen van die pagina, of als die er na tien minuten of langer op terugkomt, en nooit tussendoor. Alleen
de laatste plek wordt bewaard, hooguit een dag. Stoppen kan altijd, en dan is de plek meteen weg.

<TryIt as="planner" />

<HowItWorks />

De plek van een vestiging staat in twee kolommen van `customer_site`. `placeSite()` vult ze, met de
versie die de pagina liet zien, en `placeAfter()` maakt ze leeg bij elke wijziging die de vestiging
verplaatst.

Het antwoord van een monteur en de laatste plek zijn één rij van `engineer_position`, die elke nieuwe
plek overschrijft. Geen van beide komt in het activiteitenlog, want dat zou het spoor bewaren dat de
tabel niet bewaart. Een nieuwe plek wordt met `announceChange()` gemeld aan de kaarten die openstaan,
en de dagelijkse taak wist de plekken van meer dan een dag oud.

MapLibre tekent de achtergrond, in een deel van de code dat alleen deze pagina laadt. De spelden zijn
knoppen van de pagina zelf, die erboven liggen, dus ze blijven staan als de achtergrond niet komt. Die
komt standaard van OpenFreeMap: de browser vraagt daar de stukken kaart op die in beeld zijn. Zo weet
OpenFreeMap naar welk gebied iemand kijkt, maar geen namen, adressen of opdrachten. Met `MAP_STYLE_URL`
kies je een andere server, of met `none` geen achtergrond.

- <SourceLink path="src/modules/map/map.remote.ts" line={18}>getMap()</SourceLink>: de gegevens van de dag.
- <SourceLink path="src/modules/map/map/visit-map.svelte">visit-map.svelte</SourceLink>: de kaart en de spelden.
- <SourceLink path="src/modules/map/server/positions.ts" line={63}>keepPosition()</SourceLink>: de
  laatste plek van een monteur.

<DocsPointer doc="docs/agents/modules.md" section="Map" />
