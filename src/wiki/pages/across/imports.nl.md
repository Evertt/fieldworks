---
title: CSV importeren
summary: Bekijk klanten, locaties, apparaten of materialen uit een spreadsheet voordat je ze opslaat.
---

Beheerders openen **Instellingen → CSV importeren**. Kopieer de getoonde kolomnamen naar de eerste rij. Sla maximaal 500 rijen op als CSV in UTF-8 (300 kB) met komma’s of puntkomma’s. Zet waarden met het scheidingsteken tussen aanhalingstekens. Verdubbel aanhalingstekens in die waarden.

## Gegevens herkennen

- De code bepaalt de klant. Vul naam, locatie, plaats en land in. Herhaal dezelfde klantgegevens voor elke andere locatienaam. De eerste rij bepaalt plaats en land van de klant. Een nieuwe locatienaam voegt een locatie toe.
- Het serienummer in hoofdletters bepaalt het apparaat. Geef de exacte klantcode en locatienaam, fabrikant, model, categorie en installatiedatum in `YYYY-MM-DD`. Nieuwe categorieën worden aangemaakt. Verplaats apparaten vooraf in de app.
- Met materialen ingeschakeld vul je artikelnummer, naam, eenheid (`pcs`, `m`, `kg`, `l`) en prijs in euro in. De voorraad blijft gelijk en begint bij nul.

## Bevestigen

Controleer de regelnummers en voorgestelde wijzigingen. Lege cellen wissen de bijbehorende velden. Ontbrekende records blijven behouden. Herstel fouten in het bestand en bekijk het voorbeeld opnieuw. Bij bevestiging worden alle rijen opnieuw gecontroleerd en alle wijzigingen samen met het activiteitenlogboek opgeslagen.
