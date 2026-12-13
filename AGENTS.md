# FIX50 — werkinstructies voor de agent

## Brainstormsessies

Bij elke brainstormsessie over de diagnose-chat geldt:

1. Zet **elk** nieuw idee als taak in `docs/BRAINSTORM-WACHTRIJ.md`.
2. Voeg toe, verwijder nooit een bestaande taak. Werk een bestaand blok bij als
   het idee er al staat.
3. Geef elke taak: prioriteit, status `open`, waarom het telt, wat er moet
   gebeuren, welke bestanden het raakt, en wanneer het klaar is.
4. Rangschik op waarde en nummer opnieuw als de volgorde verandert.
5. Schrijf een regel in de log onderaan met de datum en wat er is toegevoegd.
6. **Bouw niets.** Een brainstormsessie levert alleen de wachtrij op. Werk pas
   aan een taak als de gebruiker erom vraagt.
7. Sluit de sessie af met de nieuwe taken en hun plek in de rangorde.

## Checks

- Bij een codewijziging: `npx tsc --noEmit` en `npx jest` groen.
- Rapporteer alleen wat je echt hebt gezien. Noem een check die je niet deed.
