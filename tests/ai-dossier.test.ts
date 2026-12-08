/**
 * Tests voor het diagnose-dossier: checks die over gesprekken heen bewaard
 * blijven. De chat leest ze per scooter uit de database, voegt ze samen met wat
 * de gebruiker nu zegt en laat zien welke check nog openstaat.
 */
import {
  carriedOverFindings,
  extractFindings,
  findingsFromStored,
  findingsToStored,
  formatFindingsForPrompt,
  isDiagnosisFollowUp,
  mergeFindings,
  type StoredFindings,
} from '../supabase/functions/_shared/findings';
import { buildSystemPrompt } from '../supabase/functions/_shared/prompt';

const NOW = '2026-12-08T10:00:00.000Z';
const EARLIER = '2026-12-01T09:00:00.000Z';

describe('mergeFindings', () => {
  test('dossier en dit gesprek samen, in de vaste FIX50-volgorde', () => {
    const persisted = extractFindings(['ik heb vonk']);
    const current = extractFindings(['compressie is goed']);
    expect(mergeFindings(persisted, current).map((f) => f.key)).toEqual(['vonk', 'compressie']);
  });

  test('wat de gebruiker nu zegt wint van het dossier', () => {
    const persisted = extractFindings(['geen vonk']);
    const current = extractFindings(['vonk is er nu wel']);
    const merged = mergeFindings(persisted, current);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.state).toBe('aanwezig');
  });

  test('zonder dossier verandert er niets aan het huidige gesprek', () => {
    const current = extractFindings(['de bougie is nat']);
    expect(mergeFindings([], current)).toEqual(current);
  });
});

describe('carriedOverFindings', () => {
  test('markeert alleen de checks die niet in dit gesprek genoemd zijn', () => {
    const persisted = extractFindings(['ik heb vonk', 'compressie is goed']);
    const current = extractFindings(['compressie is goed']);
    expect(carriedOverFindings(persisted, current).map((f) => f.key)).toEqual(['vonk']);
  });

  test('alles uit het dossier is overgedragen als dit gesprek niets noemt', () => {
    const persisted = extractFindings(['ik heb vonk', 'de bougie is nat']);
    expect(carriedOverFindings(persisted, []).map((f) => f.key)).toEqual([
      'vonk',
      'brandstof_cilinder',
    ]);
  });
});

describe('findingsToStored / findingsFromStored', () => {
  test('een ongewijzigde check houdt het moment waarop hij bevestigd is', () => {
    const previous: StoredFindings = { vonk: { state: 'aanwezig', at: EARLIER } };
    const stored = findingsToStored(extractFindings(['ik heb vonk']), previous, NOW);
    expect(stored.vonk).toEqual({ state: 'aanwezig', at: EARLIER });
  });

  test('een gewijzigde check krijgt het nieuwe moment', () => {
    const previous: StoredFindings = { vonk: { state: 'afwezig', at: EARLIER } };
    const stored = findingsToStored(extractFindings(['ik heb vonk']), previous, NOW);
    expect(stored.vonk).toEqual({ state: 'aanwezig', at: NOW });
  });

  test('leest het dossier terug in de vaste volgorde en negeert rommel', () => {
    const stored = {
      compressie: { state: 'aanwezig', at: NOW },
      vonk: { state: 'aanwezig', at: EARLIER },
      onbekend: { state: 'aanwezig', at: NOW },
      startmotor: { state: 'misschien', at: NOW },
    };
    const findings = findingsFromStored(stored);
    expect(findings.map((f) => f.key)).toEqual(['vonk', 'compressie']);
    expect(findings[0]!.meaning).toContain('vonk');
  });

  test('lege of kapotte invoer levert geen checks op', () => {
    expect(findingsFromStored(null)).toEqual([]);
    expect(findingsFromStored('iets')).toEqual([]);
    expect(findingsFromStored({})).toEqual([]);
  });

  test('opslaan en teruglezen verliest geen stand', () => {
    const findings = extractFindings(['ik heb vonk', 'de bougie is nat', 'compressie is goed']);
    const roundTrip = findingsFromStored(findingsToStored(findings, {}, NOW));
    expect(roundTrip).toEqual(findings);
  });
});

describe('formatFindingsForPrompt met dossier', () => {
  test('markeert een check uit een eerder gesprek', () => {
    const block = formatFindingsForPrompt(
      extractFindings(['ik heb vonk']),
      [],
      'Vraag of de bougie nat of droog is.',
      ['vonk'],
    );
    expect(block).toContain('uit een eerder gesprek');
  });

  test('een check uit dit gesprek krijgt die markering niet', () => {
    const block = formatFindingsForPrompt(extractFindings(['ik heb vonk']), [], null, []);
    expect(block).not.toContain('uit een eerder gesprek');
  });

  test('geeft een verplichte beginsamenvatting met de bevestigde checks', () => {
    const block = formatFindingsForPrompt(
      extractFindings(['ik heb vonk', 'compressie is goed']),
      [],
      'Controleer de luchtinlaat.',
      ['vonk', 'compressie'],
    );
    expect(block).toContain('BEGINSAMENVATTING');
    expect(block).toContain('vonk is bevestigd');
    expect(block).toContain('compressie is bevestigd');
  });
});

describe('isDiagnosisFollowUp', () => {
  test('herkent vervolgvragen zonder nieuwe klacht', () => {
    expect(isDiagnosisFollowUp(['en nu?'])).toBe(true);
    expect(isDiagnosisFollowUp(['wat was de volgende stap?'])).toBe(true);
    expect(isDiagnosisFollowUp(['hij start nog steeds niet'])).toBe(true);
  });

  test('een nieuwe, losse vraag is geen vervolg', () => {
    expect(isDiagnosisFollowUp(['welke rolletjes moet ik nemen?'])).toBe(false);
  });
});

describe('systeemprompt', () => {
  test('legt uit dat een dossiercheck niet opnieuw gevraagd mag worden', () => {
    const prompt = buildSystemPrompt({
      scooter: null,
      diagnosisRows: [],
      maintenance: { recent: [], openReminders: [] },
      findings: extractFindings(['ik heb vonk']),
      carriedKeys: ['vonk'],
      nextCheck: 'Vraag of de bougie nat of droog is.',
    });
    expect(prompt).toContain('uit een eerder gesprek');
    expect(prompt).toContain('Vraag een bevestigde check nooit opnieuw');
  });
});
