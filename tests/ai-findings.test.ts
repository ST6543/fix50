/**
 * Tests voor de checks-laag van de diagnose-chat: leest de gebruiker zijn eigen
 * controles ("ik heb vonk, benzine zit erin") en zorgt dat de AI daarmee verder
 * redeneert in plaats van te zeggen dat de database er niets over heeft.
 */
import {
  enforceNextCheck,
  extractFindings,
  filterRuledOut,
  formatFindingsForPrompt,
  followsNextCheck,
  hasStartComplaint,
  isRuledOut,
  nextCheckHint,
  nextCheckKind,
} from '../supabase/functions/_shared/findings';
import {
  buildSearchQueries,
  dedupeByProblem,
  dropOffTopic,
  offTopicRescueQueries,
  type SearchedDiagnosis,
} from '../supabase/functions/_shared/context';
import { buildSystemPrompt } from '../supabase/functions/_shared/prompt';

describe('extractFindings', () => {
  test('leest vonk en brandstof uit de klacht van de gebruiker', () => {
    const f = extractFindings(['ik heb vonk en nog benzine in de tank maar hij start nog steeds niet']);
    expect(f.find((x) => x.key === 'vonk')?.state).toBe('aanwezig');
    expect(f.find((x) => x.key === 'brandstof_tank')?.state).toBe('aanwezig');
  });

  test('herkent ontkenningen', () => {
    expect(extractFindings(['geen vonk']).find((x) => x.key === 'vonk')?.state).toBe('afwezig');
    expect(extractFindings(['hij vonkt niet']).find((x) => x.key === 'vonk')?.state).toBe('afwezig');
    expect(extractFindings(['de tank is leeg']).find((x) => x.key === 'brandstof_tank')?.state).toBe(
      'afwezig',
    );
    expect(
      extractFindings(['de bougie is droog']).find((x) => x.key === 'brandstof_cilinder')?.state,
    ).toBe('afwezig');
  });

  test('zwakke vonk is niet hetzelfde als geen vonk', () => {
    expect(extractFindings(['zwakke vonk']).find((x) => x.key === 'vonk')?.state).toBe('zwak');
  });

  test('de laatste vermelding wint', () => {
    const f = extractFindings(['geen vonk', 'vonk is er nu wel']);
    expect(f.find((x) => x.key === 'vonk')?.state).toBe('aanwezig');
  });

  test('bougie nat betekent brandstof in de cilinder', () => {
    const f = extractFindings(['bougie is nat na het starten']);
    expect(f.find((x) => x.key === 'brandstof_cilinder')?.state).toBe('aanwezig');
  });

  test('zonder checks blijft de lijst leeg', () => {
    expect(extractFindings(['hij start niet'])).toEqual([]);
  });
});

describe('hasStartComplaint', () => {
  test('herkent startklachten', () => {
    expect(hasStartComplaint(['mijn scooter start niet'])).toBe(true);
    expect(hasStartComplaint(['hij slaat niet aan'])).toBe(true);
    expect(hasStartComplaint(['hij start moeilijk als het koud is'])).toBe(true);
  });

  test('een vraag over iets anders is geen startklacht', () => {
    expect(hasStartComplaint(['welke rolletjes moet ik nemen?'])).toBe(false);
  });
});

describe('isRuledOut / filterRuledOut', () => {
  const findings = extractFindings(['ik heb vonk en benzine in de tank']);

  test('"Geen vonk" valt af als de gebruiker vonk heeft', () => {
    expect(isRuledOut('Geen vonk', findings)).toContain('vonk');
    expect(isRuledOut('Startmotor draait maar motor start niet', findings)).toBeNull();
    expect(isRuledOut('Zuigerveren versleten', findings)).toBeNull();
  });

  test('filter splitst de records in "past nog" en "valt af"', () => {
    const { kept, removed } = filterRuledOut(
      [{ problem: 'Geen vonk' }, { problem: 'Zuigerveren versleten' }],
      findings,
    );
    expect(kept.map((k) => k.problem)).toEqual(['Zuigerveren versleten']);
    expect(removed).toHaveLength(1);
    expect(removed[0]!.problem).toBe('Geen vonk');
  });

  test('zonder checks valt er niets af', () => {
    const { kept, removed } = filterRuledOut([{ problem: 'Geen vonk' }], []);
    expect(kept).toHaveLength(1);
    expect(removed).toHaveLength(0);
  });
});

describe('nextCheckHint', () => {
  test('vonk + benzine in de tank → vraag naar natte of droge bougie', () => {
    const f = extractFindings(['ik heb vonk en benzine in de tank, hij start niet']);
    const hint = nextCheckHint(f, { startComplaint: true });
    expect(hint).toContain('nat of droog');
  });

  test('bougie nat → compressietest', () => {
    const f = extractFindings(['ik heb vonk, benzine in de tank en de bougie is nat']);
    const hint = nextCheckHint(f, { startComplaint: true });
    expect(hint).toContain('compressietest');
  });

  test('geen vonk → eerst de ontsteking', () => {
    const f = extractFindings(['geen vonk en hij start niet']);
    const hint = nextCheckHint(f, { startComplaint: true });
    expect(hint).toContain('ontsteking');
  });

  test('vonk nooit genoemd → vonktest, geen compressie', () => {
    const f = extractFindings(['hij start niet, de bougie is nat en de compressie is goed']);
    const hint = nextCheckHint(f, { startComplaint: true });
    expect(hint).toContain('vonkt');
    expect(hint).not.toContain('compressietest');
    expect(hint).not.toContain('luchtinlaat');
  });

  test('verzuipt met natte bougie zonder vonk → vonktest', () => {
    const f = extractFindings(['hij verzuipt en de bougie is nat, hij start niet']);
    expect(nextCheckHint(f, { startComplaint: true })).toContain('vonkt');
  });

  test('geen startklacht → geen algemene hint', () => {
    expect(nextCheckHint([], { startComplaint: false })).toBeNull();
  });
});

describe('enforceNextCheck', () => {
  const volledig = extractFindings([
    'ik heb vonk, de bougie is nat en de compressie is goed, hij start niet',
  ]);

  test('vervangt een eigen record door de voorgeschreven check', () => {
    const antwoord =
      'Vonk, brandstof en compressie zijn bekend. Volgende stap: controleer de ontstekingstiming met een stroboscoop.';
    const kind = nextCheckKind(volledig, { startComplaint: true });
    expect(kind).toBe('air_intake');
    const uit = enforceNextCheck(antwoord, kind);
    expect(uit).toContain('luchtinlaat');
    expect(uit).not.toContain('ontstekingstiming');
  });

  test('laat een antwoord dat de check al volgt staan', () => {
    const antwoord =
      'Vonk, brandstof en compressie zijn bekend. Controleer nu het luchtfilter en de inlaat op valse lucht.';
    const kind = nextCheckKind(volledig, { startComplaint: true });
    expect(followsNextCheck(antwoord, kind)).toBe(true);
    expect(enforceNextCheck(antwoord, kind)).toBe(antwoord);
  });

  test('zonder voorgeschreven check blijft het antwoord gelijk', () => {
    const antwoord = 'Controleer de ontstekingstiming.';
    expect(enforceNextCheck(antwoord, 'none')).toBe(antwoord);
  });
});

describe('formatFindingsForPrompt', () => {
  test('toont de checks, wat afvalt en de volgende check', () => {
    const findings = extractFindings(['ik heb vonk en benzine in de tank, hij start niet']);
    const block = formatFindingsForPrompt(findings, [{ problem: 'Geen vonk', reason: 'vonk is al aanwezig' }], 'Vraag naar nat/droog.');
    expect(block).toContain('VASTGESTELDE CHECKS');
    expect(block).toContain('Vonk: aanwezig');
    expect(block).toContain('VALT AF DOOR DEZE CHECKS');
    expect(block).toContain('Geen vonk');
    expect(block).toContain('VOLGENDE CHECK');
  });
});

describe('buildSearchQueries', () => {
  test('zoekt op de klacht, het systeem en losse kernwoorden', () => {
    const q = buildSearchQueries('ik heb vonk en nog benzine in de tank maar hij start nog steeds niet');
    expect(q[0]).toContain('vonk');
    expect(q).toContain('start niet');
    expect(q).toContain('Ontsteking');
    expect(q).toContain('Brandstof');
    expect(q.length).toBeLessThanOrEqual(6);
  });

  test('geen dubbele vragen en geen stopwoorden', () => {
    const q = buildSearchQueries('hij start niet');
    expect(new Set(q.map((x) => x.toLowerCase())).size).toBe(q.length);
    expect(q).not.toContain('steeds');
    expect(q).toContain('start niet');
  });
});

describe('dedupeByProblem', () => {
  const row = (problem: string, score: number, engine: string): SearchedDiagnosis => ({
    id: problem + engine,
    category: 'Ontsteking',
    engine_type: engine,
    problem,
    symptoms: '',
    causes: '',
    visual_test: null,
    measurement_test: null,
    road_test: null,
    solution: null,
    severity: 'info',
    score,
  });

  test('houdt één rij per probleem en bewaart de volgorde van de zoekvragen', () => {
    // De RPC sorteert binnen één zoekvraag al op score; de eerste treffer is dus
    // de beste. Zo draagt elke zoekvraag zijn eigen (beste) treffers bij.
    const out = dedupeByProblem([
      row('Geen vonk', 4.9, 'AM6'),
      row('Geen vonk', 3.1, 'Tomos'),
      row('Zwakke vonk', 2.0, 'AM6'),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]!.engine_type).toBe('AM6');
  });

  test('een vervolgvraag houdt de eerdere startklacht in de zoekvragen', () => {
    const zonder = buildSearchQueries('de bougie is nat');
    const met = buildSearchQueries('de bougie is nat', ['hij start nog steeds niet']);
    expect(zonder).not.toContain('start niet');
    expect(met).toContain('start niet');
    expect(met.length).toBeGreaterThan(zonder.length);
  });

  test('"slaat meteen af" zoekt ook op stationair', () => {
    expect(buildSearchQueries('hij start wel maar slaat meteen af')).toContain('stationair');
  });
});

describe('dropOffTopic', () => {
  const row = (problem: string, category: string): SearchedDiagnosis => ({
    id: problem,
    category,
    engine_type: 'Vespa',
    problem,
    symptoms: '',
    causes: '',
    visual_test: null,
    measurement_test: null,
    road_test: null,
    solution: null,
    severity: 'info',
    score: 1,
  });

  test('oververhitting laat CVT-records vallen', () => {
    const rows = [row('Motor te heet', 'Koeling'), row('Koppelingshuis blauw', 'CVT')];
    const out = dropOffTopic(rows, 'hij wordt heel heet na tien minuten rijden');
    expect(out.map((r) => r.problem)).toEqual(['Motor te heet']);
  });

  test('noemt de gebruiker de koppeling zelf, dan blijft het record staan', () => {
    const rows = [row('Motor te heet', 'Koeling'), row('Koppelingshuis blauw', 'CVT')];
    const out = dropOffTopic(rows, 'hij wordt heet en het koppelingshuis is blauw');
    expect(out).toHaveLength(2);
  });

  test('"slaat meteen af" laat accu- en startrecords vallen', () => {
    const rows = [
      row('Accu zakt onder belasting', 'Accu & Elektra'),
      row('Luchtfilter verstopt', 'Luchtinlaat'),
    ];
    const out = dropOffTopic(rows, 'hij start wel maar slaat meteen af');
    expect(out.map((r) => r.problem)).toEqual(['Luchtfilter verstopt']);
  });

  test('noemt de gebruiker de accu zelf, dan blijft het record staan', () => {
    const rows = [row('Accu zakt onder belasting', 'Accu & Elektra')];
    expect(dropOffTopic(rows, 'hij slaat af en de accu is nieuw')).toHaveLength(1);
  });

  test('de tweede zoekronde gebruikt de klacht, niet het zijspoor', () => {
    expect(offTopicRescueQueries('hij start wel maar slaat meteen af')).toEqual([
      'stationair',
      'valse lucht',
    ]);
    expect(offTopicRescueQueries('hij wordt heel heet')).toEqual(['koeling', 'wordt heet']);
  });

  test('noemt de gebruiker het systeem, dan is er geen tweede ronde nodig', () => {
    expect(offTopicRescueQueries('hij slaat af en de accu is nieuw')).toEqual([]);
  });

  test('zonder klacht verandert er niets, en een lege uitkomst valt terug', () => {
    const rows = [row('Koppelingshuis blauw', 'CVT')];
    expect(dropOffTopic(rows, 'hij trilt bij optrekken')).toHaveLength(1);
    expect(dropOffTopic(rows, 'hij wordt heet')).toHaveLength(1);
  });
});

describe('buildSystemPrompt — checks-sectie', () => {
  const base = { scooter: null, diagnosisRows: [], maintenance: { recent: [], openReminders: [] } };

  test('zonder checks geen lege sectie', () => {
    const p = buildSystemPrompt(base);
    expect(p).not.toContain('VASTGESTELDE CHECKS (de gebruiker noemde dit zelf');
  });

  test('checks en volgende check komen in de prompt', () => {
    const findings = extractFindings(['ik heb vonk en benzine in de tank']);
    const p = buildSystemPrompt({
      ...base,
      findings,
      nextCheck: 'Vraag of de bougie nat of droog is.',
    });
    expect(p).toContain('VASTGESTELDE CHECKS');
    expect(p).toContain('VOLGENDE CHECK');
  });

  test('de prompt verbiedt "staat niet in de tabel"', () => {
    const p = buildSystemPrompt(base);
    expect(p).toContain('hier staat geen info over in de tabel');
    expect(p).toContain('VASTGESTELDE CHECKS is je startpunt');
  });
});
