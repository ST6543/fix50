/**
 * Tests voor de antwoordcontrole van de diagnose-chat. De regels komen uit de
 * eval (scripts/eval-chat.mjs): geen lege-databaseclaim, geen al uitgesloten
 * oorzaak en geen vraag naar een bevestigde check.
 */
import { checkAnswer, correctionPrompt, splitSentences } from '../supabase/functions/_shared/answer-checks';
import { extractFindings } from '../supabase/functions/_shared/findings';

const geenBronnen = { sourceCount: 0, findings: [], ruledOut: [] };

describe('checkAnswer', () => {
  test('keurt een lege-databaseclaim af als er bronnen zijn', () => {
    const problems = checkAnswer({
      ...geenBronnen,
      sourceCount: 3,
      message: 'Hier staat geen informatie over in de database. Controleer de bougie.',
    });
    expect(problems.map((p) => p.code)).toContain('db_empty');
  });

  test('laat dezelfde zin toe als er geen bronnen zijn', () => {
    const problems = checkAnswer({
      ...geenBronnen,
      message: 'Hier staat geen informatie over in de database.',
    });
    expect(problems).toEqual([]);
  });

  test('keurt een oorzaak af die al is uitgesloten', () => {
    const problems = checkAnswer({
      ...geenBronnen,
      sourceCount: 2,
      message: 'Vonk is er. Een mogelijke oorzaak is een lege tank. Controleer de bougie.',
      ruledOut: [{ problem: 'Lege tank', reason: 'de tank is vol' }],
    });
    expect(problems).toEqual([
      { code: 'ruled_out', detail: 'Lege tank (de tank is vol)' },
    ]);
  });

  test('een zin die de oorzaak juist afvoert telt niet als fout', () => {
    const problems = checkAnswer({
      ...geenBronnen,
      sourceCount: 2,
      message: 'Een lege tank valt af, want je tank is vol. Controleer de bougie.',
      ruledOut: [{ problem: 'Lege tank', reason: 'de tank is vol' }],
    });
    expect(problems).toEqual([]);
  });

  test('keurt een vraag naar een bevestigde check af', () => {
    const findings = extractFindings(['ik heb vonk maar hij start niet']);
    const problems = checkAnswer({
      ...geenBronnen,
      sourceCount: 2,
      findings,
      message: 'Volgende stap: controleer of de bougie vonkt. Vonkt hij wel?',
    });
    expect(problems.map((p) => p.code)).toContain('confirmed_question');
  });

  test('een goede vraag over een open check mag wel', () => {
    const findings = extractFindings(['ik heb vonk maar hij start niet']);
    const problems = checkAnswer({
      ...geenBronnen,
      sourceCount: 2,
      findings,
      message: 'Vonk is er. Is de bougie nat of droog na een startpoging?',
    });
    expect(problems).toEqual([]);
  });
});

describe('correctionPrompt', () => {
  test('noemt elk probleem in gewone taal', () => {
    const prompt = correctionPrompt([
      { code: 'db_empty', detail: 'zin' },
      { code: 'ruled_out', detail: 'Lege tank (tank is vol)' },
      { code: 'confirmed_question', detail: 'Vonk: vonkt hij wel?' },
    ]);
    expect(prompt).toContain('AFGEKEURD');
    expect(prompt).toContain('Lege tank (tank is vol)');
    expect(prompt).toContain('Vonk: vonkt hij wel?');
    expect(prompt).toContain('database');
  });
});

describe('splitSentences', () => {
  test('splitst op punten, vraagtekens en nieuwe regels', () => {
    expect(splitSentences('Eerste zin. Tweede zin?\nDerde zin!')).toHaveLength(3);
  });
});
