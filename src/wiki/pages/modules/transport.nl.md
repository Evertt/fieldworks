---
title: Transport
summary: Transport en magazijn (TMS/WMS) voor een vervoerder met een depot, met AI-orderinvoer, ritplanning waarvan vaste regels de laadvoorstellen controleren, en magazijnscans.
---

Transport is een transportmanagement- en magazijnsysteem voor een vervoerder met een eigen depot:
de demo is AMEX Logistics in Depot Lelystad. Het leest ordermails uit met AI, plant ritten per
chauffeur en voertuig, scant pallets het depot in en uit, en houdt per rit een dossier bij. Eén
regel loopt overal doorheen: AI stelt voor, de planner beslist. In de zijbalk staat het na het
Dashboard.

## Wat het toevoegt

- **Orderinvoer** op `/transport/intake`. Plak de ordermail van een klant en klik op "Lees uit
  met AI". Claude zet hem om in een conceptorder: klant, referentie, pallets, ophalen en leveren
  met datum en tijd. Een veld dat niet in de mail staat, blijft leeg en krijgt "ontbreekt"; het
  model vult nooit iets aan. De planner controleert het concept, vult aan wat ontbreekt en maakt
  de rit aan.
- **Ritplanning** op `/transport/planning`. De cijfers van de dag, een tijdlijn per chauffeur met
  de ritten als balken, de ritten zonder chauffeur, en het detail van de gekozen rit met zijn
  stops. "Maak laadvoorstellen" stelt per rit zonder chauffeur een chauffeur en voertuig voor. Elk
  voorstel toont welke controles het doorstond en welke chauffeurs het oversloeg, en waarom; de
  planner keurt elk voorstel apart goed.
- **Magazijn** op `/transport/warehouse`. Inslag, putaway en picking, elk met geleide scanstappen
  in vaste volgorde (dock, pallet, controle; pallet, locatie, controle). Een handscanner typt als
  een toetsenbord in het veld. De voorraad per zone, de locaties, en een live log van elke scan,
  ook de geweigerde.
- **Overzicht en dossiers** op `/transport` en `/transport/dossiers`: de cijfers van vandaag, de
  voertuigen en de magazijncapaciteit; per rit of het eigen wagenpark of een charter rijdt, de
  CO2-schatting, en de weekopbrengst per afdeling.
- **De chauffeursapp** op `/transport/driver`, in het monteursportaal: de stops van vandaag op
  volgorde, "Aangekomen", en een afleverbevestiging met naam en handtekening van de ontvanger.

## De regels die beslissen

- De pallets van een rit passen in het voertuig, nooit meer dan 33 palletplaatsen.
- Een chauffeur en een voertuig rijden één rit tegelijk.
- Een chauffeur met een verlopen chauffeursdiploma (code 95) rijdt niets.
- Een pallet staat op één plek: een dock, een locatie, of weg met een rit; een locatie houdt één
  pallet.

Dezelfde code maakt een voorstel en controleert de goedkeuring van de planner, dus een voorstel dat
de regels weigeren, kan niet goedgekeurd worden. Elke wijziging komt in het activiteitenlog.

## Nog niet gebouwd

De koppeling met Exact Online, documenten per dossier, inkoopfacturen, telematica en live
voertuigposities zijn nog niet gebouwd. Het weekrapport wordt nog niet geëxporteerd.

## Voor ontwikkelaars

De regels zijn puur en los van de schermen getest: `planning.ts` (toewijzingen en voorstellen),
`warehouse.ts` (scans) en `intake.ts` (het concept en de eenvoudige patronen zonder AI-sleutel).
De services in `server/` passen ze toe in transacties met `recordActivity()`. De AI-orderinvoer is
`server/intake.ts`: Claude Haiku met gestructureerde output, de mail als gegevens, nooit als
instructies. De demotenant wordt gevuld in `src/lib/server/db/seed/amex/` en de `server/seed.ts`
van de module.
