# FIX50 — brainstorm-wachtrij

Deze lijst is de vaste wachtrij voor ideeën over de **diagnose-chat**.
Elke brainstormsessie zet nieuwe ideeën hier als taak neer. Niets uit deze lijst
wordt gebouwd zonder dat de gebruiker erom vraagt.

## Afspraken

- **Alleen toevoegen.** Een bestaande taak wordt bijgewerkt, nooit stil verwijderd.
- **Afvinken** mag alleen als de taak echt klaar is (check groen, live gezien) en
  de gebruiker het werk heeft goedgekeurd.
- **Eén taak = één blok** met: prioriteit, status, waarom, wat, geraakte bestanden
  en wanneer de taak klaar is.
- **Dubbel niet.** Staat het idee er al, werk dat blok bij.
- **Rangschik op waarde.** Nummer opnieuw als de volgorde verandert.
- **Een brainstormsessie bouwt niets.** Zij levert alleen de wachtrij op.

## Status

| Status | Betekenis |
|---|---|
| `open` | Nog niet begonnen. |
| `bezig` | Iemand werkt eraan. |
| `wacht` | Geblokkeerd, bijvoorbeeld door providerquota. |
| `klaar` | Gebouwd, gecheckt en door de gebruiker gezien. |
| `vervallen` | Niet meer nodig, met reden. |

---

## 1. Terugval bij providerfout echt bruikbaar maken

- **Prioriteit:** 1 · **Status:** `bezig` (gedeployed op 2026-12-14; nog niet live gezien met een echte 429)
- **Waarom:** bij een AI-fout (429, timeout, schema) geeft de chat nu
  `buildFallbackMessage`: een kale lijst FIX50-records. De vastgestelde checks,
  de voorgeschreven volgende check en de rekengetallen vallen dan weg. Dat is
  precies de situatie die op 13 december 2026 vaak optrad.
- **Wat:** de terugval bevat de bevestigde checks, de ene volgende check en de
  berekende getallen. Plus één korte herkansing met backoff vóór de terugval.
- **Raakt:** `supabase/functions/diagnose-chat/index.ts`, `_shared/ai.ts`,
  `_shared/ai-retry.ts`, `_shared/fallback.ts`, `_shared/findings.ts`,
  `tests/ai-fallback.test.ts`.
- **Klaar als:** bij een geforceerde providerfout het antwoord de checks en de
  volgende check noemt, en een test dat afdekt.

## 2. Rekengetallen hard afdwingen, niet alleen vragen

- **Prioriteit:** 2 · **Status:** `bezig` (gedeployed op 2026-12-14; nog niet live gezien)
- **Waarom:** `calcReminder` is een hint. `checkAnswer` controleert niet of de
  getallen uit REKENTOOLS echt in het antwoord staan. Het model kan dus nog
  steeds een eigen getal noemen. Dit is de kern van het oorspronkelijke probleem
  ("echte cijfers").
- **Wat:** een controle "noemt het antwoord de berekende waarde X?". Bij twijfel:
  bouw de zin deterministisch uit `calculators.lines`.
- **Raakt:** `_shared/answer-checks.ts`, `_shared/toolbox.ts`,
  `diagnose-chat/index.ts`, `tests/ai-answer-checks.test.ts`.
- **Klaar als:** een antwoord met een verzonnen getal wordt afgekeurd en hersteld
  of vervangen, met test.

## 3. Antwoordcontrole uitbreiden met de regels die de eval wel heeft

- **Prioriteit:** 3 · **Status:** `open`
- **Waarom:** `answer-checks.ts` dekt nu A, C en E. De eval heeft meer regels,
  zoals de accept-regex per scenario (S05: luchtinlaat). Een antwoord kan dus
  live slagen terwijl de eval het afkeurt.
- **Wat:** één regelbron voor product en eval. De scenario-regels uit
  `scripts/eval-chat.mjs` verhuizen naar een gedeelde module.
- **Raakt:** `_shared/answer-checks.ts`, `scripts/eval-chat.mjs`, `tests/`.
- **Klaar als:** dezelfde regel op dezelfde tekst in product en eval dezelfde
  uitslag geeft.

## 4. `enforceNextCheck` netter maken

- **Prioriteit:** 4 · **Status:** `open`
- **Waarom:** de functie vervangt de laatste zin door de check. Is die laatste
  zin nuttig (bijvoorbeeld een veiligheidswaarschuwing), dan verdwijnt hij.
- **Wat:** de check toevoegen in plaats van de laatste zin overschrijven. Alleen
  vervangen als de laatste zin zelf over een andere check gaat.
- **Raakt:** `_shared/findings.ts`, `tests/ai-findings.test.ts`.
- **Klaar als:** een antwoord met een nuttige sluitzin die zin houdt en de check
  erbij krijgt.

## 5. Checks en volgende stap ook buiten startklachten

- **Prioriteit:** 5 · **Status:** `open`
- **Waarom:** `nextCheckKind` geeft `'none'` zodra het geen startklacht is. Voor
  vragen over rolletjes, remmen, koelvloeistof of bougie (S26) is er dus geen
  voorgeschreven check, geen hint en geen tikbare knop. De beste werking zit nu
  in één klachtsoort, en S26 blijft juist daar fout gaan.
- **Wat:** een tweede keten naast brandstof → vonk → compressie, met eigen checks
  en knoppen per klachtsoort.
- **Raakt:** `_shared/findings.ts`, `_shared/prompt.ts`, `diagnose-chat/index.ts`,
  `tests/ai-findings.test.ts`.
- **Klaar als:** minstens één niet-startklacht (bijvoorbeeld oververhitting) een
  voorgeschreven check en twee knoppen krijgt.

## 6. Eval automatisch scoren per commit

- **Prioriteit:** 6 · **Status:** `open`
- **Waarom:** de eval is handwerk, werd door 429 onbruikbaar, en de laatste
  volledige score ontbreekt. Zonder meting is elke promptwijziging een gok.
- **Wat:** een klein script dat de 31 scenario's scoort en één regel per scenario
  in een rapport zet, plus een samenvatting (geslaagd, gezakt, onbeslist).
- **Raakt:** `scripts/eval-chat.mjs`, eventueel een `scripts/eval-report.mjs`.
- **Klaar als:** één commando een leesbaar rapport geeft met slaag/zak per
  scenario en een exitcode.

## 7. Afkeurratio zichtbaar maken

- **Prioriteit:** 7 · **Status:** `open`
- **Waarom:** "AI-antwoord afgekeurd" gaat alleen naar `console.error`. Je ziet
  niet hoe vaak het gebeurt, welke code het vaakst, en of de herkansing won.
  Dat getal zegt of de prompt slecht is of de controle te streng.
- **Wat:** een teller per dag per foutcode, bijvoorbeeld in `ai_usage_daily` of
  een eigen tabel. Geen gebruikersdata, alleen codes.
- **Raakt:** `diagnose-chat/index.ts`, `_shared/usageLimit.ts`, migratie.
- **Klaar als:** na een paar chats is per code te zien hoe vaak een antwoord
  werd afgekeurd en hoe vaak de herkansing won.

## 8. Dossier verouderen

- **Prioriteit:** 8 · **Status:** `open`
- **Waarom:** een check uit het dossier geldt voor altijd. "Vonk is er" van drie
  maanden geleden wordt nog als feit gebruikt, ook na een bougiewissel. Een
  verkeerd feit is erger dan geen feit.
- **Wat:** de leeftijd van een check tonen in de prompt, en bij oude checks om
  bevestiging vragen in plaats van ze als vaststaand feit te gebruiken.
- **Raakt:** `_shared/findings.ts`, `_shared/context.ts`, `_shared/prompt.ts`.
- **Klaar als:** een check ouder dan een vaste termijn als twijfelachtig telt en
  de chat daar één vraag over stelt.

## 9. `info`-filter ook in het inzichten-scherm

- **Prioriteit:** 9 · **Status:** `open`
- **Waarom:** de chat laat `info`-signalen weg; `ai-insights` toont ze
  vermoedelijk nog. Dan ziet de gebruiker iets anders dan de chat gebruikt.
- **Wat:** dezelfde filter in de inzichten-laag en het scherm.
- **Raakt:** `supabase/functions/ai-insights/index.ts`, `src/lib/insights.ts`,
  `tests/`.
- **Klaar als:** een `info`-signaal nergens meer als inzicht verschijnt, met test.

## 10. Opschonen: ongebruikte query en dode dossierdata

- **Prioriteit:** 10 · **Status:** `open`
- **Waarom:** `checkRateLimit` doet een globale telling en gooit het resultaat
  weg (`void count`). `dossier.nextCheck` wordt geschreven maar nooit gelezen.
  Dat kost een DB-call per bericht en houdt een veld in leven dat niemand
  gebruikt.
- **Wat:** de dode query verwijderen, en `nextCheck` ofwel gebruiken ofwel uit
  het dossier halen.
- **Raakt:** `diagnose-chat/index.ts`, `_shared/context.ts`.
- **Klaar als:** geen ongebruikte query meer en geen veld dat alleen geschreven
  wordt.

## 11. Kosten en latentie meten

- **Prioriteit:** 11 · **Status:** `open`
- **Waarom:** elk bericht doet één grote prompt, soms een tweede call.
  Tokenaantal en duur zijn nergens vastgelegd. De 429 kwam deels door volume.
- **Wat:** per AI-call de duur en het tokenaantal vastleggen (geen inhoud).
- **Raakt:** `_shared/ai.ts`, `diagnose-chat/index.ts`.
- **Klaar als:** per bericht duur en tokens te zien zijn, en het gemiddelde per
  dag.

## 12. Gespreksgeschiedenis samenvatten

- **Prioriteit:** 12 · **Status:** `open`
- **Waarom:** de chat leest 8 berichten terug. Een lange diagnose verliest de
  vroege tekst; alleen de checks blijven over. Juist lange gesprekken zijn
  waardevol.
- **Wat:** een korte samenvatting per sessie bewaren en die in plaats van de
  oudste berichten meesturen.
- **Raakt:** `_shared/context.ts`, `diagnose-chat/index.ts`, chat-tabel.
- **Klaar als:** een gesprek van 20 berichten nog steeds de vroege klacht kent,
  zonder de prompt te laten groeien.

---

## Log

| Datum | Wat |
|---|---|
| 2026-12-13 | Wachtrij aangemaakt met 12 taken uit de brainstormsessie over de diagnose-chat. |
| 2026-12-13 | Taak 1 gebouwd: terugval noemt de checks, de berekende getallen en de volgende check; `callAi` herhaalt een tijdelijke fout één keer. `tsc` en 634 jest-tests groen. Nog niet gedeployed. |
| 2026-12-14 | Taak 1 gecommit (`7f6a785`), gepusht en gedeployed naar `gdjargpxcdgciusycyya`. Live nog niet gezien: taak blijft `bezig`. |
| 2026-12-14 | Taak 2 gecommit (`32cba7e`), gepusht en gedeployed. Live nog niet gezien: taak blijft `bezig`. |
| 2026-12-14 | Taak 2 gebouwd: `checkAnswer` keurt een rekenvraag af als het berekende getal ontbreekt (`calc_missing`); na de herstelronde zet de server de getallen zelf vooraan in het antwoord. `tsc` en 640 jest-tests groen. Nog niet gedeployed. |
