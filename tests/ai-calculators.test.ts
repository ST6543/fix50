/**
 * Tests voor de rekenaars in de diagnose-chat.
 *
 * Twee dingen worden bewaakt:
 *  1. De gedeelde formules in supabase/functions/_shared/calculators.ts geven
 *     exact dezelfde getallen als de app (src/lib en src/services).
 *  2. Het promptblok noemt echte getallen uit de setup en verzint niets als
 *     invoer ontbreekt.
 */
import { calculateCarb } from '../src/lib/afstel';
import { finalDriveRatio, speedDeltaPct, torqueDeltaPct } from '../src/lib/gearing';
import { idleJetTarget } from '../src/lib/jet-simulator';
import { estimateCurrentKm } from '../src/lib/km-estimate';
import { computeFuelStats } from '../src/services/fuel';
import type { FuelLog } from '../src/types';
import {
  calculateCarbAdvice,
  computeConsumption,
  estimateCurrentKm as sharedEstimateCurrentKm,
  finalDriveRatio as sharedFinalDriveRatio,
  idleJetTarget as sharedIdleJetTarget,
  speedDeltaPct as sharedSpeedDeltaPct,
  torqueDeltaPct as sharedTorqueDeltaPct,
} from '../supabase/functions/_shared/calculators';
import { buildCalculatorBlock } from '../supabase/functions/_shared/toolbox';
import { firstSetupRow } from '../supabase/functions/_shared/context';

const carbCases = [
  { cc: 50, carbMm: 12.5, material: 'ijzer' as const, setupType: 'stock' as const, cooling: 'AC' as const, engineFamilyId: 'piaggio' },
  { cc: 70, carbMm: 17.5, material: 'alu' as const, setupType: 'sport' as const, cooling: 'LC' as const, engineFamilyId: 'am6' },
  { cc: 80, carbMm: 21, material: 'ijzer' as const, setupType: 'midrace' as const, cooling: 'AC' as const, engineFamilyId: 'derbi' },
  { cc: 50, carbMm: 16, material: 'alu' as const, setupType: 'safe' as const, cooling: 'AC' as const, engineFamilyId: 'onbekend' },
];

describe('calculators — gelijk aan de app', () => {
  test('carburateur-startadvies is identiek aan calculateCarb', () => {
    for (const input of carbCases) {
      expect(calculateCarbAdvice(input)).toEqual(calculateCarb(input));
    }
  });

  test('stationairsproeier-richtpunt is identiek aan de jet-simulator', () => {
    for (const main of [60, 78, 92, 110, 135]) {
      expect(sharedIdleJetTarget(main)).toBe(idleJetTarget(main));
    }
  });

  test('vertandingsformules zijn identiek aan src/lib/gearing', () => {
    for (const [front, rear] of [
      [11, 52],
      [10, 52],
      [14, 53],
      [12, 47],
    ] as const) {
      expect(sharedFinalDriveRatio(front, rear)).toBe(finalDriveRatio(front, rear));
    }
    const oldRatio = finalDriveRatio(11, 52);
    const newRatio = finalDriveRatio(10, 52);
    expect(sharedTorqueDeltaPct(oldRatio, newRatio)).toBe(torqueDeltaPct(oldRatio, newRatio));
    expect(sharedSpeedDeltaPct(oldRatio, newRatio)).toBe(speedDeltaPct(oldRatio, newRatio));
  });

  test('km-schatting is identiek aan estimateCurrentKm', () => {
    const now = new Date('2026-12-09T00:00:00.000Z');
    const scooter = {
      current_km: 12_000,
      avg_km_per_week: 60,
      updated_at: '2026-11-01T00:00:00.000Z',
    };
    expect(
      sharedEstimateCurrentKm(
        { currentKm: scooter.current_km, avgKmPerWeek: scooter.avg_km_per_week, updatedAtIso: scooter.updated_at },
        now,
      ),
    ).toEqual(estimateCurrentKm(scooter, now));
  });

  test('verbruik is identiek aan computeFuelStats', () => {
    const logs: FuelLog[] = [
      { id: 'a', scooter_id: 's', filled_at: '2026-11-10T00:00:00.000Z', odometer_km: 1000, liters: 4, price_per_liter_cents: null, total_cents: null, station: null, notes: null, created_at: '' },
      { id: 'b', scooter_id: 's', filled_at: '2026-11-20T00:00:00.000Z', odometer_km: 1100, liters: 4, price_per_liter_cents: null, total_cents: null, station: null, notes: null, created_at: '' },
      { id: 'c', scooter_id: 's', filled_at: '2026-11-30T00:00:00.000Z', odometer_km: 1200, liters: 4, price_per_liter_cents: null, total_cents: null, station: null, notes: null, created_at: '' },
    ];
    const app = computeFuelStats(logs);
    const shared = computeConsumption(logs);
    expect(shared.avgKmPerLiter).toBe(app.avgKmPerLiter);
    expect(shared.avgLPer100km).toBe(app.avgLPer100km);
    expect(shared.count).toBe(app.count);
    expect(shared.totalLiters).toBe(app.totalLiters);
    expect(shared.lastKmPerLiter).toBe(app.points[app.points.length - 1]!.kmPerLiter);
  });
});

describe('firstSetupRow', () => {
  test('leest zowel het 1-op-1-object als een array', () => {
    const row = { cilinderinhoud_cc: 70 };
    expect(firstSetupRow(row)).toEqual(row);
    expect(firstSetupRow([row])).toEqual(row);
    expect(firstSetupRow([])).toBeNull();
    expect(firstSetupRow(null)).toBeNull();
  });
});

describe('buildCalculatorBlock', () => {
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
  const fuelLogs = [
    { liters: 4, odometer_km: 1000, filled_at: '2026-11-10T00:00:00.000Z' },
    { liters: 4, odometer_km: 1100, filled_at: '2026-11-20T00:00:00.000Z' },
    { liters: 4, odometer_km: 1200, filled_at: '2026-11-30T00:00:00.000Z' },
  ];
  const latestRun = {
    max_speed_kmh: 78,
    t0_50_s: 8.2,
    gps_quality: 'goed',
    started_at: '2026-11-25T00:00:00.000Z',
  };

  test('noemt de echte getallen uit setup, tankbeurten en meting', () => {
    const { block, lines } = buildCalculatorBlock({
      scooter,
      setup,
      fuelLogs,
      latestRun,
      now: new Date('2026-12-09T00:00:00.000Z'),
    });

    expect(lines).toHaveLength(4);
    expect(block).toMatch(/hoofdsproeier 92/);
    expect(block).toMatch(/84–91/);
    expect(block).toMatch(/midden 88/);
    expect(block).toMatch(/4 stappen rijker/);
    expect(block).toMatch(/richtpunt \(37\)/);
    expect(block).toMatch(/4,73/);
    expect(block).toMatch(/10,0% meer wielkoppel/);
    expect(block).toMatch(/9,1% minder snelheid/);
    expect(block).toMatch(/theoretisch 70,9 km\/u/);
    expect(block).toMatch(/1 op 25,0/);
    expect(block).toMatch(/4,0 L\/100km/);
    expect(block).toMatch(/1525 km \(\+325 km\)/);
  });

  test('zegt eerlijk wat ontbreekt in plaats van getallen te verzinnen', () => {
    const { block } = buildCalculatorBlock({
      scooter: { current_km: 900, avg_km_per_week: null, updated_at: '2026-12-01T00:00:00.000Z', engine_type: null },
      setup: null,
      fuelLogs: [],
      latestRun: null,
      now: new Date('2026-12-09T00:00:00.000Z'),
    });

    expect(block).toMatch(/geen advies berekend/);
    expect(block).toMatch(/geen berekening/);
    expect(block).toMatch(/Geen km-per-week ingesteld/);
    expect(block).not.toMatch(/Startadvies/);
    expect(block).not.toMatch(/1 op \d/);
  });

  test('leest vertanding met streepje en clip met tekst', () => {
    const { block } = buildCalculatorBlock({
      scooter,
      setup: { ...setup, vertanding: '11-53', naaldpositie: 'clip 4' },
      fuelLogs: [],
      latestRun: null,
      now: new Date('2026-12-09T00:00:00.000Z'),
    });
    expect(block).toMatch(/11 tanden voor, 53 achter/);
    expect(block).toMatch(/naaldclip 4/);
  });
});
