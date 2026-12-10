/**
 * Tests voor het sproeiervoorstel: de chat geeft meteen een ADD_TUNING_CHANGE
 * met de oude en de nieuwe waarde, zodat de gebruiker één tik nodig heeft.
 */
import { jetTuningProposal } from '../supabase/functions/_shared/tuning-proposal';
import { buildCalculatorBlock } from '../supabase/functions/_shared/toolbox';

const proposal = { part: 'Hoofdsproeier', oldValue: '92', newValue: '88' };

describe('jetTuningProposal', () => {
  test('stelt de wijziging voor bij een sproeiradvies', () => {
    const action = jetTuningProposal({
      answer: 'Volgens de FIX50-database is hoofdsproeier 88 het midden van het advies.',
      message: 'welke sproeier moet ik nemen?',
      proposal,
    });
    expect(action).toEqual({
      type: 'ADD_TUNING_CHANGE',
      data: {
        part: 'Hoofdsproeier',
        old_value: '92',
        new_value: '88',
        notes: 'Voorgesteld door de diagnose-chat: hoofdsproeier 92 → 88.',
      },
    });
  });

  test('geen voorstel als het antwoord niet over de sproeier gaat', () => {
    const action = jetTuningProposal({
      answer: 'Controleer de bougie en de bougiedop.',
      message: 'hij start niet',
      proposal,
    });
    expect(action).toBeNull();
  });

  test('geen voorstel als de waarde al klopt', () => {
    const action = jetTuningProposal({
      answer: 'Je sproeier staat al goed.',
      message: 'moet ik mijn sproeier aanpassen?',
      proposal: { part: 'Hoofdsproeier', oldValue: '88', newValue: '88' },
    });
    expect(action).toBeNull();
  });

  test('geen voorstel zonder berekend advies', () => {
    expect(
      jetTuningProposal({ answer: 'Je sproeier is te groot.', message: 'sproeier?', proposal: null }),
    ).toBeNull();
  });

  test('vult een lege oude waarde netjes in', () => {
    const action = jetTuningProposal({
      answer: 'Start met hoofdsproeier 88.',
      message: 'welke sproeier?',
      proposal: { part: 'Hoofdsproeier', oldValue: null, newValue: '88' },
    });
    expect(action?.data.old_value).toBeNull();
    expect(action?.data.notes).toContain('nog niet ingevuld');
  });
});

describe('buildCalculatorBlock sproeiervoorstel', () => {
  const scooter = {
    current_km: 1200,
    avg_km_per_week: 60,
    updated_at: '2026-11-01T00:00:00.000Z',
    engine_type: 'AM6',
  };
  const setup = {
    bloktype: 'AM6',
    cilinderinhoud_cc: 70,
    carburateurmaat_mm: 17.5,
    hoofdsproeier: 92,
    stationairsproeier: 38,
    naaldpositie: '3',
    vertanding: '11/52',
  };

  test('geeft de oude en de nieuwe waarde mee', () => {
    const { jetProposal } = buildCalculatorBlock({
      scooter,
      setup,
      fuelLogs: [],
      latestRun: null,
    });
    expect(jetProposal).toEqual({ part: 'Hoofdsproeier', oldValue: '92', newValue: '88' });
  });

  test('geen voorstel als de sproeier al op het midden zit', () => {
    const { jetProposal } = buildCalculatorBlock({
      scooter,
      setup: { ...setup, hoofdsproeier: 88 },
      fuelLogs: [],
      latestRun: null,
    });
    expect(jetProposal).toBeNull();
  });
});
