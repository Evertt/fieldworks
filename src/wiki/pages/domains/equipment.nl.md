---
title: Apparatuur
summary: De apparaten die op de vestigingen van klanten staan, hun servicegeschiedenis, en de QR-codes die een monteur of een klant er meteen naartoe brengen.
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

Zoek op het objectnummer of serienummer. Je kunt ook het soort apparaat, een omschrijving, de productiedatum, de vervangingstermijn in maanden, standaarduren en de prijs in euro’s vastleggen.

Een **apparaat** is één machine op de vestiging van een klant: een deur, een dockleveller, een
koelmachine. Onder **Apparatuur** houdt het kantoor ze bij. Per apparaat:

- het **serienummer** (het adres van het apparaat in de app: `/equipment/<serial>`), de fabrikant en
  het model, en eventueel de eigen naam die de klant ervoor gebruikt, zoals "Automatische deur
  kantine BES-3";
- de **categorie**, een van de eigen soorten van het bedrijf (Sectionaaldeur, Docklevellers, …),
  elk met het specialisme van de monteurs die hem onderhouden;
- de **status**: in bedrijf, onderhoud nodig, buiten gebruik of afgevoerd;
- de **klant**, de **vestiging**, en eventueel de **locatie** op de vestiging;
- wanneer het is geïnstalleerd, en tot wanneer de garantie loopt.

Een **locatie** is een plek met een naam op een vestiging: "Expeditie noord", "Dock 03", "Kantoor
1e", met een aanwijzing hoe je hem vindt. Met locaties vind je de apparaten van een vestiging terug op de
plek waar ze staan.

Vul bij de locatie eventueel een gebouw in. Op het etiket en in de lijst staat dan bijvoorbeeld **Hal A / Dock 03**. Kies de locatie bij het apparaat of filter de lijst op locatie. Het kantoor kan op de locatiepagina tekeningen en instructies toevoegen. Iedereen die de locatie mag openen kan ze lezen. Een klant ziet alleen de eigen vestigingen en kan na het scannen een apparaat kiezen om een storing te melden.

Een apparaat zonder opdrachten kun je verwijderen. Dat kun je binnen 30 seconden
[ongedaan maken](/wiki/across/undo), en dan komt het apparaat terug met zijn documenten en dezelfde
QR-code. Ook een nieuwe status die je apparaten vanuit de lijst geeft, kun je ongedaan maken, en het
verwijderen van een categorie. Dat laatste kan alleen als geen apparaat die categorie heeft.
Een eigenaar of beheerder kan een apparaat of categorie tot 30 dagen na het verwijderen
terugzetten.

## Servicegeschiedenis

De pagina van een apparaat vat zijn service samen in cijfers: hoeveel opdrachten, hoeveel daarvan
open, wat het werk kostte, en hoe lang er tussen reparaties zit. Een opdracht voor meerdere
apparaten, zoals een jaarlijkse inspectie van vijftien deuren, telt bij elk voor een vijftiende.
Daaronder staat de tijdlijn, in elke omgeving: de installatie, de meldingen en opdrachten stap voor
stap met hun foto's als kleine miniaturen, de documenten, en wat de modules toevoegen (de openingen
van de deur, gemeten condities, keuringen), met de cijfers van vandaag erboven (zie
[De tijdlijn van een apparaat](/wiki/domains/unit-timeline) en
[Foto's bij een opdracht](/wiki/orders/photos)).

## Handleidingen en documenten

Een apparaat bewaart zijn handleidingen, certificaten, tekeningen en prestatieverklaringen (CE).
Het kantoor uploadt ze op de pagina van het apparaat; de monteurs openen ze bij het apparaat in hun
portaal, en de klantcontacten in het hunne (zie
[Handleidingen en documenten](/wiki/domains/unit-documents)).

## QR-codes

Elk apparaat en elke locatie heeft een eigen QR-code, op een label gedrukt en erop geplakt. Wat de
code doet, hangt af van wie hem scant:

| Wie scant            | Waar hij naartoe leidt                                                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Een monteur**      | het apparaat (of de plek) in het monteursportaal, met zijn open opdrachten ervoor                                                                                    |
| **Een klantcontact** | de pagina van het apparaat in het klantportaal, met **Storing melden** als hoofdknop (of, voor een plek, de documenten en **Storing melden** voor de apparaten daar) |
| **Het kantoor**      | de pagina van het apparaat of de plek in de kantoorapp                                                                                                               |

De code werkt alleen voor wie erbij hoort: wie niet is ingelogd, gaat naar de inlogpagina en daarna
terug naar dezelfde code; iemand van een ander bedrijf, of een klant die het apparaat van een andere
klant scant, krijgt "niet gevonden", alsof de code niet bestaat.

**Scannen in de portalen.** De camera-app van een telefoon leest de code, en de portalen zelf ook:
de tab Scannen van het klantportaal en die van het monteursportaal openen de
camera op het hele scherm. Ze openen alleen de codes van deze app; van een andere code zeggen ze dat
die niet van ons is, en ze gaan nooit naar een andere site. Zonder camera, of als de camera
geweigerd is, kun je het serienummer typen dat onder de code staat, en dan opent dat apparaat.

**Labels van My24Service.** Apparaten en locaties die zijn overgezet, houden het label dat ze hebben: de
scanner van de portalen kent de code en opent hier het apparaat of de locatie. De camera-app van een
telefoon volgt de link op zo'n label, dus dat werkt zodra de oude linkadressen naar Fieldworks leiden.

**De labels afdrukken.** Op de vestiging van een klant drukt het labelvel de QR-labels van de
locaties en apparaten af: A4 met 3 × 8 labels van 70 × 37 mm, elk met een code, de naam, het
serienummer en waar het staat. Eén apparaat of één locatie kun je ook los afdrukken.

<TryIt as="engineer" /> <TryIt as="customer" />

<HowItWorks />

**Tabellen.** `equipment` (het apparaat), `equipment_location` en `equipment_category`. De vestiging
van een apparaat moet er een van zijn eigen klant zijn, en de locatie een van zijn eigen vestiging:
beide zijn samengestelde foreign keys, dus de database weigert een mengsel. Een apparaat met
opdrachten kun je niet verwijderen, een locatie met apparaten ook niet, en een categorie die in
gebruik is evenmin. `removeEquipment()` bewaart een kopie van wat er met een apparaat meegaat, om
terug te zetten. Serienummers zijn uniek binnen een tenant (een organisatie).

**De codes.** De URL is `/q/<token>`. Het token is niet het id van het record: `newQrToken()` maakt
24 hexadecimale cijfers (96 willekeurige bits) uit de cryptografisch veilige toevalsgetallen van
het platform, één keer, als het record wordt aangemaakt. Zo kun je een code niet uit een andere raden,
en blijft hij hetzelfde als het apparaat een andere naam krijgt of verhuist. Een unieke index houdt
tokens uniek over alle tenants heen, en die heeft het opzoeken nodig: het is de enige plek die met
opzet over tenants heen leest, omdat de code niet zegt van wie hij is.

**Scannen** is de route `src/routes/q/[token]/+server.ts`:

1. Niet ingelogd: doorsturen naar de inlogpagina, en daarna terug naar `/q/<token>`.
2. `resolveQrCode(token, userId)` zoekt het apparaat of de locatie, en het lidmaatschap van de
   gebruiker in de tenant _daarvan_. Niets gevonden betekent 404. Is de gebruiker een klantcontact,
   dan wordt het access registry (het register dat zegt wie welke gegevens mag lezen of wijzigen)
   gevraagd of hij dat apparaat of die locatie mag lezen (van zijn klant, op een vestiging die hij
   ziet), anders 404.
3. Hoort de code bij een andere organisatie van de gebruiker, dan wordt dat zijn huidige.
4. `qrDestination(target, viewer)` kiest de pagina voor de shell (de omgeving) van de kijker:
   `/my/equipment/<serial>` of `/my/locations/<id>`, `/portal/equipment/<serial>?via=qr` of
   `/portal/locations/<id>?via=qr`, of `/equipment/<serial>` of `/equipment/locations/<id>`.

Beide portalen noemen `/q/[token]` bij de routes die van hen zijn (`shells.ts`), zodat de guard van
de pagina's een scanner er niet van wegstuurt.

**Een apparaat lezen** gaat via `readUnits(scope)` (`src/lib/equipment/server/units.ts`), die het
apparaat teruggeeft zoals zijn doelgroep het ziet: het kantoor ziet de garantie en het QR-token van een
locatie, de monteur de contact- en toegangsgegevens van de vestiging, het klantcontact
alleen het adres van de vestiging. De scopes (`officeUnits()`, `engineerUnits()`,
`customerUnits(access)`) halen hun rijen uit het access registry. Zie
[wat er van het werk aan een opdracht wordt bijgehouden](/wiki/orders/work-record).

- <SourceLink path="src/lib/server/db/schema/equipment.ts" line={98}><code>equipment</code></SourceLink>, <SourceLink path="src/lib/server/db/schema/equipment.ts" line={64} symbol="equipmentLocation"><code>equipment_location</code></SourceLink>
- <SourceLink path="src/lib/equipment/server/qr.ts" line={70}><code>resolveQrCode()</code></SourceLink> en <SourceLink path="src/lib/equipment/server/qr.ts" line={95}><code>qrDestination()</code></SourceLink>
- <SourceLink path="src/routes/q/[token]/+server.ts" line={17} symbol="GET">de route <code>/q/[token]</code></SourceLink>
- <SourceLink path="src/lib/equipment/labels/labels.remote.ts" line={18}><code>getLabelSheet</code></SourceLink>
- <SourceLink path="src/lib/equipment/detail/service-history.remote.ts" line={18}><code>getServiceHistory</code></SourceLink>
- <SourceLink path="src/lib/equipment/server/equipment.ts" line={14}><code>removeEquipment()</code></SourceLink>
- <SourceLink path="src/lib/equipment/server/operations.ts" line={9}><code>unitStatus</code></SourceLink>, een nieuwe status en hoe die teruggaat

<DocsPointer doc="docs/agents/orders.md" section="Units and locations" />
