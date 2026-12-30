---
title: Foto's bij een opdracht
summary: Wie foto's bij een opdracht zet en wanneer, wie ze mag verwijderen, waar ze te zien zijn, en hoe hun bestanden worden bewaard en opgeruimd.
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

Een opdracht kan foto's hebben: van de storing, het typeplaatje, het gedane werk. Drie soorten
mensen voegen ze toe:

- **de klant**, tot vijf als hij in het klantportaal een storing meldt (zie
  [Te accepteren opdrachten](/wiki/orders/awaiting-acceptance));
- **de monteur**, op locatie, vanuit de opdracht in zijn portaal, zolang hij eraan werkt (ingepland,
  onderweg of bezig);
- **het kantoor**, op de pagina van de opdracht, tot de opdracht gefactureerd is, en in het formulier
  van een nieuwe opdracht op de telefoon.

De telefoon of browser verkleint elke foto voor hij verstuurd wordt, zodat zelfs een grote foto van
een telefoon als een paar honderd kB aankomt. Zonder JavaScript gaan de foto's zoals ze zijn, tot
10 MB per stuk en 25 MB tegelijk.

## Foto’s bij een apparaat of controlepunt zetten

Tik op de camera naast een apparaat of controlepunt. Controleer **Apparaat**, kies eventueel **Voor** of **Na** en voeg je foto’s toe. Deze gegevens gelden voor alle foto’s die je tegelijk uploadt. Je kunt bij een ander apparaat al een upload starten terwijl de eerste nog loopt. Mislukt een upload, pas dan die selectie aan en probeer het opnieuw.

Kies in de iOS-app voor monteurs één foto en tik op **Lees typeplaatje**. Vergelijk het serienummer en het model met het typeplaatje. Je kunt voor de foto een passend apparaat uit de opdracht kiezen. Een eerder gekozen apparaat of controlepunt blijft staan. Je toestel leest de tekst zelf. Je deelt de foto pas als je hem uploadt.

De klant ziet het bijschrift. Kies **Alleen intern** voor foto’s die alleen het kantoor en de ingeplande monteurs mogen zien. De koppeling met het controlepunt en het label voor of na blijven altijd intern. Tik bij **Foto’s** op de groepsnaam om terug te gaan naar de bron. Kies **Bewerken** bij je eigen foto om de gegevens te wijzigen. Met **Hele opdracht** maak je de foto los van het apparaat. Het bestand blijft hetzelfde. Verander je het gedeelde bijschrift of wie de foto mag zien, dan vervallen de handtekeningen die nog niet zijn opgeslagen.

Verhuist een apparaat naar een andere locatie, dan blijven de foto’s bij de opdracht voor de monteurs en het kantoor. Klanten kunnen de foto’s niet meer openen, ook als de opdracht al is ondertekend. In een nieuwe pdf ontbreken de foto’s en bijschriften. Eerder gedownloade exemplaren blijven ongewijzigd.

Heeft een apparaat precies één foto **Voor** en één foto **Na** bij hetzelfde controlepunt of allebei zonder controlepunt, dan staan ze naast elkaar. Gedeelde en interne foto’s blijven gescheiden. De overige foto’s blijven in de volgorde waarin je ze nam. Wil je twee foto’s loskoppelen, bewerk dan één foto en kies bij **Moment** voor **Geen label**. De bestanden blijven ongewijzigd.

Bij een apparaat met het label voor of na kun je een voorgesteld bijschrift overnemen, aanpassen en opslaan. Alleen het opgeslagen bijschrift komt op de werkbon van de klant. Het voorstel gebruikt het serienummer en het gekozen label. De app leest geen beeldgegevens en laat de tekst van het controlepunt weg.

## Wie een foto mag verwijderen

- **Het kantoor** mag elke foto van een opdracht verwijderen, altijd.
- **Wie een foto toevoegde** (de monteur, het klantcontact) mag hem verwijderen, zolang de opdracht
  nog gedaan moet worden: niet meer als hij afgerond, gefactureerd of geannuleerd is. Een monteur
  die van de opdracht wordt gehaald, kan de zijne niet meer verwijderen.
- Verder niemand, en niemand in een andere organisatie, ziet een verwijderknop of komt langs de
  server.

Elke toegevoegde, bewerkte of verwijderde foto staat in de activiteit van de opdracht, met wie het deed.

## Waar foto's te zien zijn

- De pagina van de opdracht op kantoor, met een fotokaart om ze toe te voegen en te verwijderen.
  Zolang er geen foto's zijn, staat **Foto's** bij **Toevoegen**.
- De opdracht van de monteur, met dezelfde kaart.
- De pagina van de opdracht bij de klant, voor gedeelde foto’s die het klantcontact mag zien.
- De tijdlijn van een apparaat, in elke omgeving: kleine miniaturen bij het afronden van de
  opdracht of bij de toegevoegde foto's; in het monteursportaal tellen de opdrachten van een gescand
  apparaat ook de hunne.

Een gedeelde foto van een apparaat is zichtbaar voor klantcontacten met toegang tot die vestiging. Verhuist het apparaat naar een andere vestiging of verdwijnt het van de opdracht, dan blijft de foto intern tot je hem opnieuw koppelt. Voor foto’s zonder apparaat, ook oudere uploads, heb je toegang tot de hele opdracht nodig. Dat geldt ook voor miniaturen, rechtstreekse links en gegevens op de werkbon. Interne foto’s staan niet op de tijdlijn of werkbon en gaan niet mee naar een partner.

<TryIt as="engineer" /> <TryIt as="planner" />

<HowItWorks />

**Eén bestand per foto.** Elke foto is een rij in `order_photo` (een tenanttabel waarvan de rijen
meegaan als hun opdracht wordt verwijderd), met wie hem toevoegde (`userId`) en zijn plek tussen de
foto's van de opdracht. Het bestand staat in de foto-opslag: de R2-bucket `PHOTOS` op Cloudflare,
elders een map (`PHOTOS_DIR`), onder sleutels die met het id van de tenant beginnen. `/photos/<id>`
geeft een foto alleen aan wie die foto mag zien (`servePhoto()`), en anders een 404, ook bij
een ander id.

**Wie wat mag** is de regel `order_photo` van het toegangsregister: een deel van `order`, voor klantcontacten beperkt door `sharedOrderPhoto()`. De rij in `order_photo_unit` bewaart de oorspronkelijke vestiging. De optionele rij in `checklist_photo` koppelt dezelfde foto aan een controlepunt. De wijziging (verwijderen) is voor het kantoor bij allemaal;
monteurs en klantcontacten krijgen een eigen wijziging via `partOf()` met `changedBy`: van de
opdrachten die ze lezen, de foto's die ze toevoegden, zolang de opdracht in `pendingOrderStatuses`
zit. `photosOf()` zegt elke pagina per foto of de kijker hem mag verwijderen. Toevoegen gaat naar
de wijziging van `order` (het kantoor, of de monteur van de opdracht) en `mayAddPhotos()` voor zijn
status.

**Toevoegen** is `addPhotos` en **verwijderen** `deletePhoto`, één formulier elk voor elke shell
(`forAnyRole`: het register beslist de rest). Toevoegen zet de bestanden eerst weg, buiten de
transactie (`withStoredPhotos()`), want op Cloudflare houdt een transactie elk ander verzoek op;
daarna legt de transactie ze vast en logt ze. Mislukt die, dan worden de opgeslagen bestanden weer
verwijderd. De fotokiezer (`photo-picker.svelte`) verkleint elke foto tot 1600 pixels als JPEG; de
server controleert elk bestand opnieuw op zijn bytes (JPEG, PNG of WebP) en zijn grootte.

**Opruimen.** Een foto verwijderen haalt zijn rij weg in een transactie, en daarna het bestand,
zodra die is vastgelegd. Een verwijderde opdracht [kan terugkomen](/wiki/across/undo), dus de
bestanden van zijn foto's blijven staan. Die, en wat er gemist wordt (een server die ertussenin
stopte, een verwijdering die mislukte), ruimt `sweepOrderPhotos()` van de dagelijkse run op:
bestanden van de tenant waar geen rij naar wijst, ook geen bewaarde rij van een verwijderde
opdracht, zodra ze een dag oud zijn, zodat een formulier dat nog verstuurd wordt zijn bestanden
houdt. Zowel de map als de bucket kunnen daarvoor hun bestanden op een voorvoegsel opsommen.

**Gedeeld met de documenten van apparaten.** Wegzetten voor de transactie, verwijderen erna, het
opruimen en een bestand geven zijn één set hulpfuncties, `#lib/server/files/stored.ts`, die de
[documenten](/wiki/domains/unit-documents) van apparaten ook gebruiken: `withStoredFiles()`,
`discardFiles()`, `sweepFiles()` (op een sleutelvoorvoegsel en een query van de sleutels waar rijen
naar wijzen) en `serveStoredFile()`. De sleutels van foto's beginnen met `<tenant>/orders/`, die van
documenten met `<tenant>/equipment/`, dus de ene opruimronde ziet de bestanden van de andere nooit.

**Verzoekgroottes.** Workers nemen 100 MB per verzoek. Een eigen Node-server (`adapter-node`) neemt
`BODY_SIZE_LIMIT`, 512 KB tenzij ingesteld: zet die op `26M` (README.md).

- <SourceLink path="src/lib/orders/server/photos.ts" line={203}><code>addPhotosLater()</code></SourceLink>
  en <SourceLink path="src/lib/orders/server/photos.ts" line={255}><code>removeOrderPhoto()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/photos.ts" line={110}><code>withStoredPhotos()</code></SourceLink>
- <SourceLink path="src/lib/server/files/stored.ts" line={90}><code>withStoredFiles()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/photos.ts" line={343}><code>sweepOrderPhotos()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/photos.ts" line={364}><code>servePhoto()</code></SourceLink>
- <SourceLink path="src/lib/server/access/core.ts" line={143}><code>order_photo</code></SourceLink>
- <SourceLink path="src/lib/orders/photos.remote.ts" line={22}><code>addPhotos</code></SourceLink>
  en <SourceLink path="src/lib/orders/photos.remote.ts" line={30}><code>deletePhoto</code></SourceLink>
- <SourceLink path="src/lib/server/db/schema/orders.ts" line={425} symbol="orderPhoto"><code>order_photo</code></SourceLink>

<DocsPointer doc="docs/agents/orders.md" section="Photos" />
