---
title: Partnerbedrijven
summary: Laat een ander bedrijf het werk uitvoeren en volg de voortgang op je eigen opdracht.
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## Bedrijven koppelen

Beide bedrijven schakelen Partnerbedrijven in bij Instellingen. Een beheerder opent
`/partners/settings` en geeft de bedrijfscode aan de andere beheerder. Vul die code precies
in om een verzoek te sturen. De ontvanger kan het accepteren of afwijzen. De afzender kan
het intrekken. Beide beheerders kunnen de samenwerking beëindigen. Dan vervallen de opdrachten
die nog wachten op acceptatie. Geaccepteerd werk gaat door en afgerond werk blijft zichtbaar.

## Een opdracht delen

Kies **Naar partner sturen** op een open opdracht (bij **Toevoegen**, of op de kaart met partners als hij al eens is verstuurd), kies een bedrijf en voeg eventueel een bericht
toe. De partner krijgt de contactgegevens van de klant, de werkadressen, de apparaten en de
werkomschrijving. Het afgesproken adres gaat ook mee als er geen apparaten zijn. Privénotities bij een locatie en andere vestigingen blijven bij jou. Op kantoor kunnen ze de opdracht accepteren, plannen of met een reden afwijzen.
Je ziet hun opdrachtnummer en voortgang op je eigen opdracht. Intrekken kan zolang er nog geen monteur is vertrokken. Dit geldt ook voor doorgestuurde opdrachten.

Tot het vertrek van de monteur gaan wijzigingen in omschrijving, prioriteit en dag mee. Beide bedrijven bepalen de dag volgens de Nederlandse tijd. Bij een andere dag blijven de begintijd en duur van de afspraak bij de partner gelijk. Heeft de
partner hetzelfde veld aangepast, dan zien beide bedrijven een waarschuwing. Spreek af wat de
waarde wordt en pas de kopie aan. Een geaccepteerde opdracht mag naar een derde bedrijf.
Elk bedrijf deelt de gegevens met de directe partner.

## Het resultaat terugsturen

Schrijf een **Bericht voor de afzender** bij de ontvangen opdracht. Gewone notities blijven intern.
Je kunt meerdere bedrijven inschakelen of na een afwijzing een ander bedrijf vragen. Beschrijf per bedrijf het werk in het bericht.
Na afronding ziet de afzender de uren, het bericht, de handtekeningen, gebruikte materialen en geselecteerde foto’s. Prijzen en voorraad blijven gescheiden. Kies **Foto delen** voor een kopie bij afronding of direct daarna. Een verstuurde kopie kun je niet intrekken. De afzender controleert het resultaat en kiest
**Onze opdracht afronden**.

Wijzigt de uitvoerder na afronding de geboekte uren, dan ziet de afzender het nieuwe totaal. De handtekeningen en foto’s van de oplevering blijven staan.

<HowItWorks />

## Hoe de koppeling werkt

Elk bedrijf bewaart een eigen `partner_share` bij de opdracht. Een gedeelde sleutel koppelt
de twee. De ontvanger onthoudt per afzender de klant en de vestiging. Staat een serienummer
al bij een andere vestiging, dan stopt de overdracht. De hook `orders.saved` werkt beide
kanten in één transactie bij, nadat elke module zijn deel van de opdracht heeft opgeslagen, zodat de
onderdelen van een afgeronde opdracht compleet zijn. Na afronding werkt `orders.hoursChanged` alleen de uren bij.

<DocsPointer doc="docs/agents/tenancy.md" section="Partner companies" />
