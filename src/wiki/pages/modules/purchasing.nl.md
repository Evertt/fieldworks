---
title: Inkoop
summary: Bestel materialen bij leveranciers en neem op wat binnenkomt.
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## Zie wat bijna op is

**Inkoop** begint met de materialen die bijna of helemaal op zijn en nog niet op een lopende
inkooporder staan, per leverancier waar je ze het laatst kocht. **Bestellen bij …** begint een order
voor die groep, met genoeg van elk om weer ruim voorraad te hebben. Pas hem aan voor je hem opslaat.

## Zoek een order

De lijst eronder toont de concepten en de orders die onderweg zijn. Zoek op nummer, leverancier of
referentie, en filter op leverancier, status, verwachte datum of totaal. Wis het statusfilter om alle
orders te zien, ook de ontvangen en geannuleerde.

## Bestel het

Een inkooporder begint als concept: een leverancier, wanneer je het verwacht, en materialen met een
aantal en wat ze kosten. **Bestellen** maakt hem definitief, en **Printen of als pdf opslaan** zet hem op je briefpapier. Zet het vinkje aan om hem ook naar de
leverancier te mailen. Fieldworks onthoudt wat elk materiaal kostte en waar je het kocht. Boek hele stuks en gebruik voor andere eenheden maximaal twee decimalen. De opmerkingen op de inkooporder gaan mee in de e-mail. Als iemand de order, de leverancier of de ontvangst intussen heeft gewijzigd, open dan de nieuwste versie.

## Goederen ontvangen

Staan er meer dan 50 regels open? Kies een genummerde groep. Bekijk na elke ontvangst welke regels nog openstaan voordat je de volgende groep kiest.

**Goederen ontvangen** vraagt hoeveel er van elk materiaal binnen is, en waar het heen gaat: het
magazijn, of een bus. Het staat meteen op voorraad, met het nummer van de inkooporder in de
geschiedenis van het materiaal. Een levering in delen kan ook: de order blijft open tot alles er is,
of tot je de rest annuleert.

## Zie wat het opbrengt

**Omzet en marge** toont de materialen op opdrachten die in een jaar zijn afgerond: hoeveel, voor
hoeveel, en wat er overblijft na wat ze bij je laatste inkoop kostten.

Leveranciers staan onder **Leveranciers** op dezelfde pagina, waar je ze zoekt en sorteert. Alleen kantoor ziet de inkoop: monteurs
en klanten zien nooit wat iets jou kost.

De einddatum in je eigen tijdzone bepaalt in welk jaar een opdracht meetelt. Zonder einddatum telt de opdracht niet mee. De marge is een schatting met de huidige inkoopprijs. Zonder inkoopprijs blijft de marge onbekend.

<HowItWorks />

Een levering loopt via `receiveDelivery()` van de materialenmodule, dus de voorraadgeschiedenis en
het logboek lezen als wanneer je voorraad met de hand ontvangt. Bestellen vult `material_supplier`:
waar een materiaal het laatst is gekocht, waarop de lijst van wat bijna op is groepeert.

<DocsPointer doc="docs/agents/modules.md" section="Purchasing" />
