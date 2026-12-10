/**
 * Tests voor de signalen in de diagnose-chat: de laatste ai-insights-signalen
 * plus de vers berekende trend uit de eigen tankbeurten en metingen.
 */
import { mergeInsightLines } from '../supabase/functions/_shared/insights';
import {
  detectFuelTrendServer,
  detectPerformanceDropServer,
  detectRunTrendServer,
} from '../supabase/functions/_shared/signals';
import { buildSystemPrompt } from '../supabase/functions/_shared/prompt';

describe('mergeInsightLines', () => {
  const stored = [
    {
      kind: 'onderhoud',
      severity: 'let op',
      title: 'Onderhoud bijna nodig',
      detail: 'Je zit 200 km onder de 6000 km-beurt.',
    },
    {
      kind: 'verbruik',
      severity: 'let op',
      title: 'Verbruik verslechterd',
      detail: 'Oud bericht met de vorige week.',
    },
  ];

  test('zet de verse signalen vooraan en houdt de echte getallen', () => {
    const live = [
      {
        kind: 'verbruik',
        severity: 'let op',
        title: 'Verbruik verslechterd',
        detail: 'Je rijdt nu 1 op 22,4 i.p.v. eerder 1 op 26,1.',
      },
    ];
    const lines = mergeInsightLines(stored, live);
    expect(lines[0]).toContain('1 op 22,4');
    expect(lines.filter((l) => l.includes('Verbruik verslechterd'))).toHaveLength(1);
    expect(lines.some((l) => l.includes('Onderhoud bijna nodig'))).toBe(true);
  });

  test('houdt het aantal regels beperkt', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      kind: 'verbruik',
      severity: 'let op',
      title: `Signaal ${i}`,
      detail: 'detail',
    }));
    expect(mergeInsightLines([], many, 5)).toHaveLength(5);
  });

  test('lege lijsten geven geen regels', () => {
    expect(mergeInsightLines([], [])).toEqual([]);
  });
});

describe('trendsignalen voor de chat', () => {
  test('verbruikstrend met echte getallen', () => {
    const logs = [
      { odometer_km: 1000, liters: 4, filled_at: '2026-10-01' },
      { odometer_km: 1150, liters: 4, filled_at: '2026-10-10' },
      { odometer_km: 1300, liters: 4, filled_at: '2026-10-20' },
      { odometer_km: 1400, liters: 4, filled_at: '2026-11-01' },
      { odometer_km: 1490, liters: 4, filled_at: '2026-11-10' },
    ];
    const signal = detectFuelTrendServer(logs);
    expect(signal).not.toBeNull();
    expect(signal!.detail).toMatch(/1 op \d+,\d/);
    expect(signal!.kind).toBe('verbruik');
  });

  test('meetafwijking en meet-trend uit dezelfde reeks', () => {
    const runs = [
      { setup_id: 'a', t0_50_s: 8, started_at: '2026-11-01T10:00:00Z' },
      { setup_id: 'a', t0_50_s: 7.5, started_at: '2026-11-02T10:00:00Z' },
      { setup_id: 'a', t0_50_s: 8.2, started_at: '2026-11-03T10:00:00Z' },
      { setup_id: 'a', t0_50_s: 8.3, started_at: '2026-11-04T10:00:00Z' },
      { setup_id: 'a', t0_50_s: 8.4, started_at: '2026-11-05T10:00:00Z' },
      { setup_id: 'a', t0_50_s: 8.5, started_at: '2026-11-06T10:00:00Z' },
    ];
    const drop = detectPerformanceDropServer(runs);
    expect(drop!.title).toBe('Trager dan je beste meting');
    expect(drop!.detail).toMatch(/\d,\d\d s/);
    const trend = detectRunTrendServer(runs);
    expect(trend).not.toBeNull();
  });
});

describe('systeemprompt met signalen', () => {
  test('zet de signalen als apart blok in de prompt', () => {
    const prompt = buildSystemPrompt({
      scooter: null,
      diagnosisRows: [],
      maintenance: { recent: [], openReminders: [] },
      insightContext: ['- [verbruik · let op] Verbruik verslechterd: je rijdt nu 1 op 22,4.'],
    });
    expect(prompt).toContain('SIGNALEN');
    expect(prompt).toContain('1 op 22,4');
    expect(prompt).toMatch(/Verzin geen trend/);
  });

  test('zonder signalen komt er geen leeg blok', () => {
    const prompt = buildSystemPrompt({
      scooter: null,
      diagnosisRows: [],
      maintenance: { recent: [], openReminders: [] },
    });
    expect(prompt).not.toContain('SIGNALEN (');
  });
});
