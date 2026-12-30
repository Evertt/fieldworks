---
title: Rollen en shells
summary: Wie Fieldworks gebruiken, de drie shells waarin ze werken, en wat elke rol daar kan.
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import RoleSwitcher from "#wiki/widgets/role-switcher/role-switcher.svelte";
</script>

Fieldworks is één app met drie **shells** (omgevingen, elk met eigen pagina's): de kantoorapp,
het monteursportaal en het klantportaal. Iemand werkt in één daarvan, en welke dat is, hangt af van
zijn rol in de organisatie. Elke shell heeft eigen pagina's, een eigen menu en eigen grenzen aan
wat hij laat zien.

<RoleSwitcher />

## De kantoorapp

Voor de mensen die het bedrijf draaien: planners, en de eigenaren en beheerders die ook de
organisatie beheren. Hij begint op `/`, het dashboard, en het hele bedrijf zit erin:

- **Opdrachten**: de lijst, de opdrachtpagina, het formulier. Maak een opdracht, geef hem een
  status, plan hem in (een monteur, een dag, een tijd), en accepteer of wijs de storingen af die
  klanten melden. Een badge bij Opdrachten telt de meldingen die nog wachten.
- **Klanten, Apparatuur en Monteurs**: de gegevens, met hun vestigingen, apparaten en locaties.
- **Activiteit**: het log van wie wat heeft gewijzigd.
- **Modules**: wat de organisatie heeft aangezet, zoals Planning of Facturatie, elk met een eigen
  plek in het menu.
- **Instellingen**, alleen voor eigenaren en beheerders: leden, uitnodigingen, opdrachttypes,
  apparatuurcategorieën, welke modules aan staan en [Onlangs verwijderd](/wiki/across/undo).

Bij **Instellingen → Standplaatsen** kan een eigenaar of beheerder een kantoor of werkplaats
toevoegen waar monteurs hun rit kunnen beginnen of eindigen. Vul een naam, het adres en de
coördinaten van de ingang in. Controleer de speld op de kaart en bevestig de plek bij het opslaan.
Het kantoor en de monteurs kunnen deze standplaatsen zien. Het factuuradres staat hier los van.

Het [zoekvak](/wiki/across/search) boven aan elke pagina vindt dat allemaal. In het menu onder je naam, onder aan de
zijbalk, staan je account en de taal, het thema en de modus.

De rollen op kantoor: `owner` en `admin` (eigenaar en beheerder: de managers) en `member`
(medewerker). Een medewerker doet alles hierboven, behalve de instellingen.

Op de telefoon is er voor hen een kleinere set pagina's, op `/planner`: **Te doen** (meldingen om te
accepteren, opdrachten om te plannen, en wat er van eerdere dagen over is), **Dag** (wie doet wat),
**Opdrachten** (vind ze allemaal), **Klanten** en **Meer**. Een opdracht opent om hem te accepteren of te plannen en om de monteur of
de klant te bellen, en met **Nieuwe opdracht**, bij Te doen en op de pagina van een klant, maak je er een in vier stappen. Dag toont alle bezoeken, ook als het er meer dan 50 zijn. Een bezoek staat bij de hoofdmonteur en bij elke collega. In de maand telt het één keer mee. Open het planvenster opnieuw als iemand de opdracht intussen gewijzigd heeft.

Een nieuwe opdracht vraagt één ding tegelijk: **Contact** (de klant en de vestiging), **Opdracht** (wat
voor werk, en wanneer), **Werk** (wat er moet gebeuren, aan welke apparaten) en **Aanvullend** (de
monteur, foto's en opmerkingen). Wat uit een antwoord volgt, is al ingevuld: de enige vestiging van een klant, het
adres en de contactpersoon daarvan, een tijd op de gekozen dag, en de laatste dag. Met de terugknop
van de browser, of door te vegen, ga je een stap terug. Het formulier van het kantoor zelf heeft op de telefoon dezelfde stappen.

In de planner kun je meteen een **Nieuwe opdracht** invullen. Open **Onvoltooide opdrachten**
en kies **Verdergaan** om een concept af te maken.
Met **Concept verwijderen** gooi je het weg. Je kunt verder zolang de planner open blijft.
Voeg de foto's opnieuw toe als je terugkomt. Valt de verbinding weg bij het aanmaken? Probeer het
opnieuw met dezelfde gegevens. Als de opdracht al is aangemaakt, krijg je hetzelfde nummer terug.
Met **Opdracht opnieuw openen** haal je de gegevens opnieuw op.

**Meer** leidt naar al het andere van het kantoor: elk onderdeel van het menu, de scanner voor QR-codes
en, voor eigenaren en beheerders, de instellingen. Bij een opdracht of klant opent **Alles van deze
opdracht** (of **klant**) de volledige pagina op kantoor.

## De mobiele app

Eén iPhone-app heeft de pagina's voor de telefoon: wie zich aanmeldt bepaalt of hij het
monteursportaal, het klantportaal of de pagina's van de planner opent. De pagina's van het kantoor
staan er ook in, onder de tab **Meer** van de planner, en de tabs blijven daar onderaan het scherm
staan. Voor afdrukken, het bewaren van de uren als spreadsheet, het melden van een fout en deze wiki is
een browser nodig; een factuur opent als pdf. De eigen pagina's van de monteur blijven voor wie aan een
monteur is gekoppeld: een eigenaar die zelf ook klussen doet, koppelt zijn eigen account op de
pagina van die monteur.

De app werkt zoals de eigen apps van een telefoon. Een veeg vanaf de linkerrand (op Android het
teruggebaar) gaat een pagina terug, een pagina omlaag trekken ververst hem, en een formulier komt
onderaan het scherm omhoog en sluit als je het omlaag trekt. De balken maken plaats als je omlaag scrolt
(op Android schuiven ze weg, op een iPhone worden ze klein), en komen terug als je omhoog scrolt. Op een iPhone zijn de balken van matglas,
op Android zien ze eruit als die van Android zelf. Een opdracht van de monteur is er korter dan in de
browser: de belangrijkste knop blijft onderaan het scherm staan, en de tijd, materialen, foto's,
chat en notities openen elk als een eigen pagina. Controleer de namen en teken allebei op hetzelfde scherm.
Kies daarna **Klus afronden**.

## Het monteursportaal

Voor monteurs in het veld, op de telefoon: een app, met knoppen, rijen en velden zo groot als een
duim nodig heeft. Op het scherm van een bureau staat het in een telefoon, zoals de monteur het ziet.
Het begint op `/my`: de opdrachten die voor de monteur zijn ingepland, per dag, en de recente. Een opdracht opent met wat de monteur op locatie nodig
heeft: de klus, de apparaten, de vestiging met de toegangsinstructies, en de contactpersoon van de
klant, met knoppen om te bellen en te mailen. Onderaan het scherm staan de tabs **Mijn werk**, de
pagina's van de modules die de organisatie heeft (**Ritten**, **Uren**) en **Scannen**.

Tik bovenaan een openstaande opdracht op de contactpersoon om te bellen of op de vestiging
voor de route. De contactgegevens op de opdracht gaan voor die van de klant. Zijn er meerdere
vestigingen, dan werkt de snelkoppeling alleen als er een afspreekplek is gekozen. De
toegangsinstructies komen uit de gegevens van die vestiging. De planner kan in de notities
bevestigen dat de onderdelen klaarliggen. Dat kun je niet afleiden uit de voorraad.

Is er ruimte, tik dan op een afgekeurd checklistpunt met datum om de eerdere opdracht voor
hetzelfde apparaat te openen. Actuele instructies gaan voor. Alleen de monteurs op de openstaande
opdracht zien dit overzicht. Het komt niet in het klantportaal, in e-mails of op de pdf. Zonder
verbinding kan de geïnstalleerde app tot een week lang een kopie van een eerder geopende opdracht
tonen. Kijk eerst wanneer de app die kopie heeft opgeslagen.

In tests met verzonnen voorbeelden verschijnt **Belangrijkste bevindingen tonen** als er meer afkeurpunten zijn dan er ruimte is. De testdienst kiest uit genummerde bevindingen. De app toont de oorspronkelijke tekst, datum, het serienummer en de link. Met **Oorspronkelijk overzicht tonen** ga je terug naar het eerste overzicht. Duurt het te lang, dan blijft het overzicht staan. Veranderen de gegevens tijdens de selectie, dan haalt de app het overzicht opnieuw op.

Bij een ingeplande opdracht tikt de monteur op **Ik ben onderweg** als hij vertrekt; de klant leest
dat in zijn portaal en krijgt het te horen. Daarna start hij de klus (of meteen), registreert hij zijn tijd, voegt hij notities en foto's toe en rondt hij de klus
af: de klant tekent op het scherm (of de monteur noteert waarom dat niet kan), en de monteur ook. Wie de QR-code van een apparaat of een plek
scant, opent die in dit portaal, met de open opdrachten van de monteur ervoor, een apparaat ook
met zijn handleidingen en documenten om ter plekke te openen en zijn tijdlijn (zie
[De tijdlijn van een apparaat](/wiki/domains/unit-timeline)): met de camera van de telefoon, of met
de tab **Scannen**, die de code in de app leest.

Een monteur ziet alleen de opdrachten die aan hem zijn toegewezen. De rol is `engineer`, en een
eigenaar of beheerder koppelt het account aan de gegevens van een monteur, op de pagina van die
monteur.

## Het klantportaal

Voor de klantcontacten, de eigen contactpersonen van de klant, op de telefoon: een app zoals het
monteursportaal, op het scherm van een bureau in een telefoon. Elke pagina heeft bovenaan een balk
in de kleur van de organisatie, met de titel van de pagina, waar hij over gaat (een apparaat, het
nummer van een opdracht), een pijl terug en de bel, en onderaan een tabbalk: Start, Opdrachten,
Scannen, Apparatuur en Meer. Onder Meer staan de pagina's van de modules van de organisatie
(energie, de onderdelenshop, de partnerbonus), de taal en weergave, wisselen van organisatie, en afmelden.

Start is `/portal`: een knop om een storing te melden, de open opdrachten van de klant (ook die nog
niet geaccepteerd zijn) en het laatst afgeronde werk. Daarnaast zijn er pagina's voor hun
opdrachten, apparaten en locaties, als lijsten met rijen om op te tikken. De pagina van een
opdracht volgt hem op een tijdlijn: ontvangen, monteur ingepland, monteur onderweg, opgelost (of
afgewezen, met de reden). De bel in de kop meldt elke wijziging van hun opdrachten, en het
klantcontact dat een storing meldde, krijgt ook een e-mail per wijziging, in de taal waarin hij
hem meldde.

De agenda bovenaan Opdrachten toont een maand, met een teken op de dagen dat er iemand komt. Tik op een
dag om de bezoeken te zien.

Een rij op Start, **Alle vestigingen**, opent `/portal/sites`: alle vestigingen die het
klantcontact volgt in één beeld, live, de slechtste bovenaan, zodat een hoofdkantoor in één
oogopslag ziet waar een storing openstaat, een monteur onderweg is of een apparaat kritiek is (zie
[Alle vestigingen](/wiki/domains/sites-overview)). Elke vestiging heeft een eigen pagina met haar
apparaten en openstaand werk, en een onderhoudsrapportage om af te drukken (zie
[Rapportage per vestiging](/wiki/domains/site-report)).

Wie de QR-code van een apparaat scant, met de camera van de telefoon of met de tab Scannen, komt op
de pagina van dat apparaat: een kaart met wat het is en waar het staat, de status en wat de modules van de organisatie
toevoegen (de conditie als badge, de keuringsstatus en de dag van het laatste onderhoud), dan een
grote knop Storing melden met het apparaat al ingevuld, dan een link naar de handleidingen en
documenten, met hoeveel het er zijn (zie [Handleidingen en documenten](/wiki/domains/unit-documents)),
en dan wat er met het apparaat gebeurt: de cijfers van vandaag en de tijdlijn (zie
[De tijdlijn van een apparaat](/wiki/domains/unit-timeline)). Wie de code van een locatie scant,
komt bij Storing melden, met de apparaten op die locatie om uit te kiezen. De tab Scannen opent
alleen de codes van deze app; van een andere code zegt hij dat die niet van ons is. Zonder camera,
of als de camera geweigerd is, kun je in plaats daarvan het serienummer onder de code typen.

Bij een storing melden vraagt het portaal wat er aan de hand is (deur sluit niet, schade, geluid of
anders), wat er mis is en hoe dringend het is (de hoogste urgentie heet hier "stilstand", waar het
kantoor "spoed" zegt), en het neemt tot vijf foto's mee, die de telefoon eerst verkleint. Het soort
storing en de urgentie zijn grote chips, de foto's vierkante tegels met een "+" om er een toe te
voegen, en de verzendknop blijft onderaan het scherm. Een apparaat dat al bekend is (gescand, of
gemeld vanaf zijn pagina) staat onder de titel. De pagina
van de opdracht toont ze weer, aan het klantcontact en aan het kantoor, met de foto's die de monteur
of het kantoor later toevoegen (zie [Foto's bij een opdracht](/wiki/orders/photos)).

Een klantcontact ziet alleen de gegevens van zijn eigen klant, en als het kantoor hem voor slechts
een paar vestigingen heeft uitgenodigd, alleen die van die vestigingen. De notities van de monteurs
ziet hij niet; van een monteur ziet hij de voornaam. De rol is `customer`; een eigenaar of
beheerder nodigt een klantcontact uit vanaf de pagina van de klant, onder Portaaltoegang.

## Je account

Iedereen heeft **Je account** in het menu, welke rol je ook hebt: je naam en je wachtwoord. Wijzig je
dat, dan word je overal elders uitgelogd. **Wachtwoord vergeten?** op de inlogpagina mailt een link om
een nieuw wachtwoord te kiezen. De link werkt één keer, een uur lang. Er zijn maximaal drie pogingen per account per uur. Na een geslaagde reset vervallen alle links en moet je op elk apparaat opnieuw inloggen.

## Meer dan één organisatie

Wie bij meerdere organisaties hoort, werkt in één tegelijk, en kan in elke een andere rol hebben.
Wisselen kan je dus in een andere shell brengen. Op kantoor opent de naam van de organisatie,
bovenaan de zijbalk, de lijst. Op de pagina's voor de telefoon staat **Wissel van organisatie** in
het menu rechtsboven, en in het klantportaal onder Meer. Wie één organisatie heeft, ziet het daar niet.

## En een vierde plek: /ops

Ontwikkelaars hebben een klein gedeelte op `/ops` om de meldingen te lezen die mensen via Probleem melden vastleggen,
en om verwijderde records van elke organisatie terug te zetten of definitief te verwijderen.
**Organisaties** toont de bedrijven hier en hoeveel ze
ermee werken, en voegt er een toe: de eigenaar krijgt een uitnodiging per mail. Het is geen shell van een tenant (een organisatie in de app) en staat niet in `shells.ts`; alleen
de e-mailadressen in `DEVELOPER_EMAILS` komen erin.

Zolang er nog niemand lid is, kun je de uitnodiging opnieuw versturen vanuit het overzicht. De oude link vervalt dan. Mislukt de mail, dan blijft de organisatie staan. Controleer het mailvervoer en verstuur de uitnodiging opnieuw.

<HowItWorks />

Eén bestand kent de shells: `src/lib/auth/shells.ts`. Elke shell heeft een `name`, een `home` (waar
zijn leden beginnen, en waar de guard ze naartoe terugstuurt vanaf een pagina die niet van hen is) en
`owns(routeId)` (welke pagina's van hem zijn, op basis van het route-id van SvelteKit, zodat de pagina's van
een module in dezelfde route group meetellen). De guard is de controle die bij elke pagina
meekijkt; een route group is een map met de routes van één omgeving.

| Shell      | `home`    | Eigen routes                                                                    |
| ---------- | --------- | ------------------------------------------------------------------------------- |
| `office`   | `/`       | elke route behalve het klantportaal (een kantoormedewerker mag `/my` bekijken)  |
| `engineer` | `/my`     | de route group `(mobile)/(engineer)`, en de links van de QR-codes, `/q/[token]` |
| `customer` | `/portal` | de route group `(mobile)/(customer)`, en de links van de QR-codes               |

**Welke shell een lid krijgt**, bepaalt `shellOf(roles)`, op basis van zijn rollen in de huidige
organisatie: een lid met als enige teamrol `engineer` krijgt het monteursportaal, een lid met als
enige rol `customer` het klantportaal, ieder ander de kantoorapp. Wie naast `engineer` ook een
kantoorrol heeft, werkt op kantoor.

**De guard** is `handleGuard` in `hooks.server.ts`. Bij elk paginaverzoek van een ingelogde
gebruiker vraagt hij `shellOf(roles).owns(routeId)`, en hij stuurt door naar de `home` van de
shell als de pagina niet van die shell is. Wie niet is ingelogd, gaat naar de inlogpagina en daarna
terug. `/wiki` is openbaar en blijft erbuiten.

De guard beslist alleen welke pagina je mag openen. Wat je mag lezen, beslist de server nog een
keer: via de gate waarmee elke remote function is gemaakt (`forMembers`, `forEngineers`,
`forCustomers`, …) en via het access registry. Een remote function is een functie op de server die
een pagina direct aanroept, de gate de toegangscontrole die ervoor zit, en het access registry het
register dat zegt wie welke gegevens mag lezen of wijzigen. Zo krijgt een klant die het opdrachtnummer van een
andere klant raadt een 404, via welke pagina hij het ook vraagt.

**De monteur, de klant en de planner delen één telefoonweergave.** De planner werkt met de
rechten van het kantoor. De drie layouts onder `(mobile)` gebruiken dezelfde `<PhoneShell>`.
Op een breed scherm met een muis staat elke pagina in een telefoonkader. Op een telefoon
vult ze het scherm. De root van het kader heeft `data-touch`, waar de
tikmaten op letten: de onderdelen van de kit krijgen, via hun `data-slot`, knoppen, rijen en
menu-items van 44 px, chips en velden van 48 px met tekst van 16 px (bij kleinere zoomt een
telefoon in), en labels boven velden in kleine hoofdletters. Het kantoor heeft geen `data-touch`
(behalve in de mobiele app, die het op elke pagina heeft)
en houdt zijn compactere maten. De pagina geeft de `<AppBar>` een titel en zo nodig een teruglink.
De layout levert de tabbladen en de knoppen in de balk. Hij blijft meldingen ontvangen als je
naar een andere pagina gaat. De scanner heeft in plaats van de balk een eigen titel en sluitknop. De scanner leest codes met de `BarcodeDetector` van de browser, of met
het pakket `barcode-detector` waar die er niet is, en opent alleen de eigen `/q/<token>`-links van
de app.

De demoaccounts volgen dezelfde verdeling: Jan is medewerker (op kantoor), Lev monteur, Marieke
klantcontact.

- <SourceLink path="src/lib/auth/shells.ts" line={31}><code>shells</code> en <code>shellOf()</code></SourceLink>
- <SourceLink path="src/lib/auth/roles.ts">de rollen</SourceLink>, met <code>isFieldEngineer()</code> en
  <code>isCustomerContact()</code>
- <SourceLink path="src/hooks.server.ts" line={171}><code>handleGuard</code></SourceLink>
- <SourceLink path="src/wiki/widgets/role-switcher/roles.ts">de kaarten hierboven</SourceLink>
- <SourceLink path="src/lib/shells/phone-shell.svelte">de gedeelde telefoonweergave</SourceLink>
- <SourceLink path="src/lib/shells/phone-frame.svelte">het telefoonkader</SourceLink> en
  <SourceLink path="src/lib/themes/touch.css">de tikmaten</SourceLink>
- <SourceLink path="src/routes/qr-scanner.ts" line={14}><code>scannedPath()</code></SourceLink>, wat de scanner opent

<DocsPointer doc="docs/agents/tenancy.md" section="Tenancy" />
