---
title: Statussen en automatisering
summary: Eigen statussen voor opdrachten, en de mails, statussen en meldingen die vanzelf volgen.
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## Eigen statussen

De vaste stappen van een opdracht zeggen of hij gepland, bezig of afgerond is. Je eigen statussen
zeggen waar hij op wacht of wat er is gebeurd: _Wacht op onderdelen_, _Klant niet aanwezig_. Een
beheerder houdt ze bij op `/automations/settings`: de naam, de kleur, of monteurs hem in hun app
kunnen kiezen en of klanten hem bij hun opdracht zien. Oranje en rode staan ook in de
opdrachtenlijst zolang de opdracht open is.

Kantoor kiest er een op de pagina van de opdracht, een monteur bij de klus in de app, allebei met
een notitie. De opdracht bewaart ze allemaal, zodat je kunt teruglezen hoe het ging.

De opdrachtenlijst heeft een kolom **Eigen status** met de laatste die elke opdracht kreeg. Filter op
een of meer statussen, of op opdrachten zonder, en je ziet bijvoorbeeld alles wat op onderdelen wacht.
Sorteren volgt je eigen volgorde van de statussen.

## Wat vanzelf volgt

Een automatisering begint op een van drie momenten:

- de opdracht zet een vaste stap, zoals _Afgerond_
- de opdracht krijgt een van je eigen statussen
- een aantal dagen voor of na de geplande datum, de aanmaakdatum of de afronding

Kies een of meer opdrachttypen, prioriteiten en klanten. Een lege groep laat alles toe. Kies je reparatie en onderhoud plus spoed? Dan geldt de regel alleen voor spoedreparaties en spoedonderhoud. Daarna mailt hij de klant, de melder,
de monteurs of een ander adres, geeft hij de opdracht een status of waarschuwt hij kantoor. De tekst
van een mail kan gegevens van de opdracht noemen, zoals `{{order}}` en `{{date}}`: het formulier
somt ze allemaal op.

Automatiseringen starten elkaar niet, en een stap ongedaan maken start er geen. Een factuur
annuleren ook niet: de opdrachten worden dan weer _Afgerond_, maar het werk was al gedaan. De
instellingenpagina toont wat ze het laatst deden, en waarom er een mislukte.

Geef voor herinneringen een heel aantal dagen op. Sla je een regel opnieuw op, dan slaat het systeem
openstaande uitvoeringen van de vorige versie over. Dat gebeurt ook als de opdracht een andere klant
krijgt, buiten de filters valt of als de datum voor een herinnering verandert. Je ziet bij de
instellingen waarom. Voor een mail heb je een ontvanger en een werkende mailserver nodig. Bij een
melding kun je de concepttekst bewaren zonder een ontvanger te kiezen.

<HowItWorks />

## Hoe het werkt

Wat een automatisering start, zet een uitvoering klaar in dezelfde transactie. Zodra die is
vastgelegd, voert het systeem hem uit: eerst de status en de melding, daarna de mail. Een uitvoering
wordt geclaimd voordat hij begint, zodat een mail nooit twee keer uitgaat. De dagelijkse taak zet die
van een datum klaar, hooguit één keer per opdracht en datum, en haalt twee gemiste dagen in.

<DocsPointer doc="docs/agents/orders.md" section="Statuses of the tenant's own" />
