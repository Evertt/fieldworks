---
title: De demo proberen
summary: Log met één klik in als planner, monteur of klant van de demo van Salvo Connect, en wat je in elke rol kunt proberen.
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
	import DemoSwitchedOff from "#wiki/parts/demo-switched-off.svelte";
</script>

De demo is een verzonnen servicebedrijf, Salvo Connect: het onderhoudt de Salvo-docksystemen van
Castell, waarbij elke schakelkast, Wheel-Lok, sleutelinterlock en elk dockverkeerslicht bij de
docks van een klant een QR-code heeft. Twee andere verzonnen bedrijven laten andere kanten van de
app zien: SHLTR, dat deuren, docks, trappen en airco installeert en keurt, en AMEX Logistics, een
vervoerder met een depot. De namen en notities zijn in het Nederlands, zoals bij een Nederlands
bedrijf, in welke taal je de app ook gebruikt.

Waar de demo aan staat (op staging, en op de eigen computer van een ontwikkelaar), heeft de
inlogpagina onder het formulier vijf knoppen, **Inloggen als**: Planner, Monteur, Klant, Energie
(SHLTR) en Transport (AMEX). Eén klik en je bent ingelogd; je typt niets. De knoppen **Probeer het
als …** op deze pagina doen hetzelfde voor de eerste drie: elke knop logt je in met zijn rol en opent de startpagina van die rol. Ze verschijnen alleen waar de
demo aan staat en je nog niet in de demo bent ingelogd. Ben je dat wel, dan wissel je met
**Bekijk als** (zie hieronder).

<DemoSwitchedOff />

## Als planner

Je komt binnen op het dashboard van kantoor, als Lotte Janssen, planner.

<TryIt as="planner" />

Probeer eens:

1. Open **Opdrachten**. Zoek, filter op status of type, groepeer, pas de kolommen aan.
2. Open een opdracht met de status **Nieuw (te accepteren)**: die heeft een klant gemeld.
   Accepteer hem, dan krijgt hij de status Nieuw, of plan hem meteen in met een monteur, een dag en
   een tijd. Of wijs hem af met een reden.
3. Open een opdracht en wijzig de status, vanuit de lijst of vanuit het formulier van de opdracht.
4. Open een klant, dan een van zijn vestigingen, een apparaat en de servicegeschiedenis van dat
   apparaat.
5. Open **Activiteit**: alles wat je net hebt gedaan, staat in het log.

## Als monteur

Je komt binnen in het monteursportaal, als Martijn Vos, op een pagina in telefoonformaat.

<TryIt as="engineer" />

1. Open een opdracht die voor vandaag is ingepland, en kies **Klus starten**.
2. Schrijf wat uren en voeg een notitie toe.
3. Kies **Klus afronden**: teken met je vinger of muis, en teken nog een keer als monteur.

Wissel daarna naar de planner (zie hieronder) en open die opdracht: de aftekening en de notitie
staan erop.

## Als klant

Je komt binnen in het klantportaal, als Esther Kramer, die bij
Distributiecentrum Lelystad werkt, dat 20 Salvo-apparaten heeft.

<TryIt as="customer" />

1. Open **Apparatuur** en een van de apparaten: de handleidingen, het keuringsrapport, de
   geschiedenis en het volgende onderhoud, zoals een scan van de QR-code ze laat zien.
2. Kies **Storing melden**. De melding verschijnt bij je opdrachten, als **Opdracht nog niet
   geaccepteerd**. De nieuwste melding, een noodstop op dock 4, wacht al.
3. Wissel naar de planner (zie hieronder), accepteer hem, en open **Docks** voor je docks, live.

Je ziet alleen de gegevens van je eigen bedrijf. De opdrachten en apparaten van de andere klanten staan er
niet bij, en je komt er ook niet bij door het adres te veranderen.

## Energie, bij SHLTR

**Energie (SHLTR)** op de inlogpagina logt je in als Marloes Hendriks, de eigenaar van SHLTR, op het
dashboard van kantoor. Open **Energie** en een locatie: het live vermogen, de zones en deuren, en
onder **Per asset** de installaties die je kunt bedienen. Zie [Energie](/wiki/modules/energy).

## Transport, bij AMEX Logistics

**Transport (AMEX)** logt je in als de planner van een vervoerder. Plak een ordermail in de
orderinvoer, maak laadvoorstellen voor de ritten van de dag, en volg de scans in het magazijn. Zie
[Transport](/wiki/modules/transport).

## Wisselen zonder uit te loggen

Ben je eenmaal binnen, dan heeft het gebruikersmenu **Bekijk als**, met dezelfde vijf rollen en de
huidige aangevinkt. Kies een andere en je wordt ingelogd als die rol en naar de startpagina ervan
gestuurd. Zo zie je het snelst één wijziging van twee kanten: meld een storing als klant, accepteer
hem als planner, en zie de opdracht van de klant veranderen.

De energierol is de eigenaar van SHLTR, want een installatie bedienen mag alleen een beheerder of
eigenaar; de andere vier beheren niets. De demogegevens worden bij elke deploy opnieuw gemaakt, dus
wat iemand wijzigt, blijft niet staan.

<HowItWorks />

Het inloggen gaat zonder wachtwoord, dus het bestaat alleen waar de omgeving dat zegt:
`DEMO_SIGN_IN=true` (in de variabelen van staging in `wrangler.jsonc`, of in de `.env` van een
ontwikkelaar). Productie zet die niet. Waar het uit staat, wordt er niets van getoond, en elke
aanroep ervan antwoordt met 404 voordat er gelezen wordt wat er is gepost.

**De browser stuurt alleen de naam van de rol.** De server koppelt die aan een vast account
(`demoAccounts` in `src/routes/demo-accounts.server.ts`) en controleert dat het
account bestaat, bij de organisatie van dat account hoort en nog de shell (de omgeving) van de rol heeft
(`shellOf(roles).name`). Daarna logt hij in via better-auth met het demowachtwoord uit de seed (de
demogegevens), zoals het inlogformulier zou doen, zodat de sessie en de organisatie ervan dezelfde
zijn als na het intypen. Niets uit het verzoek kiest het account.

**Bekijk als** logt in met de gekozen rol en beëindigt daarna de oude sessie, in één verzoek.
Mislukt het nieuwe inloggen, dan blijft de oude sessie bestaan.

**`TryIt`** (de knop op deze pagina) post het formulier van de inlogpagina, `demoSignIn`, met zijn
rol. Hij vraagt `demoSignInEnabled()` en `getViewAs()` (die alleen antwoordt voor iemand die in de
demo is ingelogd), en toont niets als het inloggen uit staat, als de bezoeker al in de demo is, of
als hij het niet kan vragen.

- <SourceLink path="src/routes/demo.remote.ts" line={23}><code>demoSignInEnabled</code>, inloggen en Bekijk als</SourceLink>
- <SourceLink path="src/routes/demo-accounts.server.ts">welk account elke rol is</SourceLink>
- <SourceLink path="src/routes/demo-roles.ts">de vijf rollen</SourceLink>
- <SourceLink path="src/wiki/parts/try-it.svelte">de knop</SourceLink>

<DocsPointer doc="README.md" section="Demo login" />
