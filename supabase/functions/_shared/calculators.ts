/**
 * Rekenaars voor de diagnose-chat.
 *
 * De chat gebruikt dezelfde formules als de FIX50-app:
 *  - carburateur-startadvies: src/lib/afstel.ts (calculateCarb)
 *  - vertanding: src/lib/gearing.ts
 *  - kilometerstand-schatting: src/lib/km-estimate.ts
 *  - verbruik: src/services/fuel.ts (computeFuelStats)
 *
 * De Edge Function (Deno) kan die bestanden niet importeren: ze gebruiken de
 * padalias `@/` en React Native-imports. Daarom staan de formules hier
 * gebundeld. tests/ai-calculators.test.ts bewaakt dat beide kanten dezelfde
 * getallen geven; verandert een formule in de app, dan faalt die test.
 *
 * Pure functies: geen Deno-globals, geen netwerk, dus direct testbaar.
 */

// ── Carburateur ───────────────────────────────────────────────────────

export type CarbMaterial = 'ijzer' | 'alu';
export type CarbSetupType = 'stock' | 'sport' | 'midrace' | 'safe';
export type Cooling = 'AC' | 'LC';

export interface CarbAdviceInput {
  /** Cilinderinhoud in cc. */
  cc: number;
  /** Carburateurmaat in mm. */
  carbMm: number;
  material: CarbMaterial;
  setupType: CarbSetupType;
  cooling: Cooling;
  /** Id uit ENGINE_FAMILIES in de app; bepaalt alleen de bougiecode. */
  engineFamilyId?: string;
}

export interface CarbAdvice {
  jetLow: number;
  jetHigh: number;
  clip: number;
  heat: number;
  plug: string | null;
  powerbandRpm: number;
}

/** Bougiefamilies uit src/lib/afstel.ts (alleen de gebruikte ids). */
const PLUG_BY_FAMILY: Record<string, string> = {
  'minarelli-h': 'BRxHS',
  'minarelli-v': 'BRxHS',
  piaggio: 'BPRxES',
  peugeot: 'BRxHS',
  am6: 'BRxES',
  derbi: 'BRxES',
  honda: 'BRxHSA',
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function roundTo(n: number, step: number): number {
  return Math.round(n / step) * step;
}

/** Zelfde berekening als calculateCarb in src/lib/afstel.ts. */
export function calculateCarbAdvice(input: CarbAdviceInput): CarbAdvice {
  const { cc, carbMm, material, setupType, cooling } = input;
  const plugTemplate = PLUG_BY_FAMILY[input.engineFamilyId ?? 'onbekend'] ?? null;

  let base = 52 + (cc - 50) * 0.72 + (carbMm - 12.5) * 3.15;
  if (material === 'alu') base += 3;
  if (cooling === 'AC') base += 3;
  else base -= 1;
  if (setupType === 'stock') base -= 4;
  if (setupType === 'sport') base += 2;
  if (setupType === 'midrace') base += 7;
  if (setupType === 'safe') base += 6;

  const jetLow = clamp(roundTo(base - 3, 1), 55, 135);
  const jetHigh = clamp(roundTo(base + 4, 1), 58, 140);

  let clip = 3;
  if (carbMm >= 21 || setupType === 'midrace') clip = 4;
  if (setupType === 'stock' && carbMm <= 17.5) clip = 2;
  if (setupType === 'safe') clip = Math.min(4, clip + 1);
  if (cooling === 'AC' && setupType !== 'stock') clip = Math.min(5, clip + 1);

  let heat = 8;
  if (cc <= 50 && setupType === 'stock') heat = 7;
  if (cc >= 80 || setupType === 'midrace') heat = 9;
  if (cooling === 'LC' && heat < 9 && cc >= 70) heat += 1;

  const plug = plugTemplate ? plugTemplate.replace('x', String(heat)) : null;

  let rpm = 6800 + (cc - 50) * 34 + (carbMm - 12.5) * 105;
  if (setupType === 'stock') rpm -= 350;
  if (setupType === 'sport') rpm += 450;
  if (setupType === 'midrace') rpm += 1200;
  if (material === 'alu') rpm += 550;
  else rpm -= 200;
  const powerbandRpm = Math.round(rpm / 100) * 100;

  return { jetLow, jetHigh, clip, heat, plug, powerbandRpm };
}

/** Vuistregel voor de stationairsproeier (src/lib/jet-simulator.ts). */
export function idleJetTarget(mainJet: number): number {
  return Math.min(60, Math.max(28, Math.round(mainJet * 0.4)));
}

// ── Vertanding ────────────────────────────────────────────────────────

/** Eindoverbrengingsverhouding R = achter / voor (src/lib/gearing.ts). */
export function finalDriveRatio(front: number, rear: number): number {
  if (front <= 0 || rear <= 0) return 0;
  return rear / front;
}

/** Relatief verschil in wielkoppel bij gelijk motorkoppel. */
export function torqueDeltaPct(oldRatio: number, newRatio: number): number {
  if (oldRatio <= 0) return 0;
  return (newRatio / oldRatio - 1) * 100;
}

/** Relatief verschil in snelheid bij gelijk toerental. */
export function speedDeltaPct(oldRatio: number, newRatio: number): number {
  if (newRatio <= 0) return 0;
  return (oldRatio / newRatio - 1) * 100;
}

// ── Kilometerstand-schatting ──────────────────────────────────────────

const MS_PER_DAY = 24 * 3600 * 1000;
const MAX_EXTRAPOLATION_WEEKS = 26;

export interface KmEstimateInput {
  currentKm: number;
  avgKmPerWeek: number | null;
  updatedAtIso: string;
}

export interface KmEstimate {
  estimatedKm: number;
  isEstimated: boolean;
  daysSinceUpdate: number | null;
  addedKm: number;
  capped: boolean;
}

/** Zelfde berekening als estimateCurrentKm in src/lib/km-estimate.ts. */
export function estimateCurrentKm(input: KmEstimateInput, now: Date = new Date()): KmEstimate {
  const base = Math.max(0, Math.floor(input.currentKm));
  const perWeek = input.avgKmPerWeek;

  if (perWeek == null || perWeek <= 0) {
    return { estimatedKm: base, isEstimated: false, daysSinceUpdate: null, addedKm: 0, capped: false };
  }

  const anchorMs = new Date(input.updatedAtIso).getTime();
  if (Number.isNaN(anchorMs)) {
    return { estimatedKm: base, isEstimated: false, daysSinceUpdate: null, addedKm: 0, capped: false };
  }

  const daysSince = Math.max(0, (now.getTime() - anchorMs) / MS_PER_DAY);
  const weeks = daysSince / 7;
  const capped = weeks > MAX_EXTRAPOLATION_WEEKS;
  const effectiveWeeks = Math.min(weeks, MAX_EXTRAPOLATION_WEEKS);
  const addedKm = Math.floor(perWeek * effectiveWeeks);

  return {
    estimatedKm: base + addedKm,
    isEstimated: addedKm > 0,
    daysSinceUpdate: Math.floor(daysSince),
    addedKm,
    capped,
  };
}

// ── Verbruik ──────────────────────────────────────────────────────────

export interface FuelLogLike {
  liters: number;
  odometer_km: number;
  filled_at: string;
}

export interface ConsumptionSummary {
  /** Aantal tankbeurten dat meetelt. */
  count: number;
  /** Gemiddeld verbruik als km per liter ("1 op X"); null met minder dan 2 bruikbare beurten. */
  avgKmPerLiter: number | null;
  avgLPer100km: number | null;
  /** Verbruik tussen de laatste twee bruikbare beurten. */
  lastKmPerLiter: number | null;
  totalLiters: number;
}

/**
 * Zelfde berekening als computeFuelStats in src/services/fuel.ts:
 * chronologisch sorteren, alleen oplopende kilometerstanden tellen mee.
 */
export function computeConsumption(logs: FuelLogLike[]): ConsumptionSummary {
  const sorted = [...logs].sort((a, b) => a.filled_at.localeCompare(b.filled_at));
  const points: { lPer100km: number; distanceKm: number; kmPerLiter: number }[] = [];
  let prev: FuelLogLike | null = null;
  let totalLiters = 0;

  for (const log of sorted) {
    totalLiters += log.liters;
    if (prev !== null && log.odometer_km > prev.odometer_km) {
      const distanceKm = log.odometer_km - prev.odometer_km;
      const lPer100km = (log.liters / distanceKm) * 100;
      points.push({ distanceKm, lPer100km, kmPerLiter: lPer100km > 0 ? 100 / lPer100km : 0 });
      prev = log;
    } else if (prev === null) {
      prev = log;
    }
  }

  const totalDistance = points.reduce((sum, p) => sum + p.distanceKm, 0);
  const avgLPer100km =
    points.length > 0
      ? points.reduce((sum, p) => sum + p.lPer100km * p.distanceKm, 0) / totalDistance
      : null;
  const avgKmPerLiter = avgLPer100km !== null && avgLPer100km > 0 ? 100 / avgLPer100km : null;

  return {
    count: logs.length,
    avgKmPerLiter,
    avgLPer100km,
    lastKmPerLiter: points.length > 0 ? points[points.length - 1]!.kmPerLiter : null,
    totalLiters,
  };
}
