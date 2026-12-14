/**
 * Tests voor de terugval van de diagnose-chat als de AI niet meewerkt.
 * De gebruiker moet dan nog steeds zien wat hij zelf al noemde, welke getallen
 * de server berekende en welke ene check nu hoort.
 */
import { buildFallbackAnswer, pickCalculatorLines } from '../supabase/functions/_shared/fallback';
import { formatFindingsForFallback, makeFinding } from '../supabase/functions/_shared/findings';
import { isRetryableAiError, RETRY_DELAY_MS } from '../supabase/functions/_shared/ai-retry';

const CALC = [
  'Sproeier/carburateur: Gemonteerd: hoofdsproeier 92. Startadvies bij 70 cc en 17,5 mm: 86–92 (midden 89).',
  'Vertanding: 11 tanden voor, 52 achter → verhouding 4,73.',
  'Verbruik: gemiddeld 1 op 26,1 (3,83 L/100km) over 6 tankbeurten. Laatste meting: 1 op 22,4.',
  'Kilometerstand: 12.400 km, 3 dagen geleden bijgewerkt. Geen km-per-week ingesteld, dus geen schatting.',
];

const ROWS = [
  {
    problem: 'Valse lucht via het inlaatspruitstuk',
    symptoms: 'Onregelmatig stationair, valt uit bij gas los',
    causes: 'Gescheurde pakking of losse slangklem',
    solution: 'Pakking vervangen en slangklemmen controleren',
  },
  { problem: 'Bougiedop met te veel weerstand', symptoms: null, causes: null, solution: null },
];

describe('terugval-antwoord zonder AI', () => {
  it('noemt de bevestigde checks en sluit af met de voorgeschreven check', () => {
    const answer = buildFallbackAnswer({
      message: 'hij start niet',
      rows: ROWS,
      findings: [makeFinding('vonk', 'aanwezig'), makeFinding('brandstof_tank', 'aanwezig')],
      calcLines: CALC,
      nextCheck: 'plug_wet',
    });

    expect(answer).toContain('Wat je al noemde: vonk is bevestigd, brandstof in de tank is bevestigd.');
    expect(answer).toContain('Deze FIX50-diagnoses passen nog het meest bij je klacht:');
    expect(answer.trim().endsWith('.')).toBe(true);
    // De check staat achteraan, als laatste regel.
    const lastBlock = answer.split('\n\n').pop() ?? '';
    expect(lastBlock.startsWith('Volgende FIX50-check:')).toBe(true);
    expect(lastBlock.toLowerCase()).toContain('nat of droog');
  });

  it('neemt alleen de rekenregel mee die bij de vraag past', () => {
    const answer = buildFallbackAnswer({
      message: 'mijn verbruik is ineens veel hoger, 1 op 20',
      rows: ROWS,
      calcLines: CALC,
    });
    expect(answer).toContain('1 op 26,1');
    expect(answer).toContain('1 op 22,4');
    expect(answer).not.toContain('Sproeier/carburateur');
    expect(answer).not.toContain('Vertanding');
  });

  it('noemt bij een startklacht geen rekengetallen waar niet naar gevraagd is', () => {
    const answer = buildFallbackAnswer({
      message: 'hij start niet',
      rows: ROWS,
      findings: [makeFinding('vonk', 'afwezig')],
      calcLines: CALC,
      nextCheck: 'ignition',
    });
    expect(answer).not.toContain('Berekend uit je eigen gegevens');
    expect(answer).toContain('vonk is niet in orde');
    expect(answer.split('\n\n').pop()).toContain('Volgende FIX50-check:');
  });

  it('blijft eerlijk als er geen FIX50-record past', () => {
    const answer = buildFallbackAnswer({ message: 'iets vaags', rows: [] });
    expect(answer).toContain('nog niet betrouwbaar bepalen');
    expect(answer).toContain('Controleer eerst wat je zelf veilig kunt zien');
  });

  it('kiest geen rekenregel zonder onderwerp in de vraag', () => {
    expect(pickCalculatorLines(CALC, 'hij maakt een raar geluid')).toEqual([]);
    expect(pickCalculatorLines(CALC, 'hoe staat mijn sproeier?')).toHaveLength(1);
  });

  it('geeft een lege regel als de gebruiker nog niets noemde', () => {
    expect(formatFindingsForFallback([])).toBe('');
  });
});

describe('herkansing bij een AI-fout', () => {
  it('herhaalt alleen tijdelijke fouten', () => {
    expect(isRetryableAiError('provider_status_429')).toBe(true);
    expect(isRetryableAiError('provider_status_503')).toBe(true);
    expect(isRetryableAiError('timeout')).toBe(true);
    expect(isRetryableAiError('netwerk')).toBe(true);
    expect(isRetryableAiError('leeg_antwoord')).toBe(true);
  });

  it('herhaalt een verkeerde key of een slecht verzoek nooit', () => {
    expect(isRetryableAiError('provider_status_401')).toBe(false);
    expect(isRetryableAiError('provider_status_400')).toBe(false);
    expect(isRetryableAiError('AI_API_KEY ontbreekt (server secret)')).toBe(false);
    expect(isRetryableAiError(undefined)).toBe(false);
  });

  it('wacht kort tussen de twee pogingen', () => {
    expect(RETRY_DELAY_MS).toBeLessThanOrEqual(2000);
  });
});
