/**
 * Rekentoolblok voor de systeemprompt.
 *
 * Leest de setup, de tankbeurten en de laatste GPS-meting van één scooter en
 * zet de uitkomsten van de FIX50-rekenaars als vaste regels in de prompt. Zo
 * krijgt het model echte getallen in plaats van algemene tekst.
 *
 * Ontbreekt invoer, dan zegt de regel dat eerlijk. Er wordt niets geschat of
 * verzonnen: elke aanname (materiaal, gebruikstype) staat erbij.
 */
import {
  calculateCarbAdvice,
  computeConsumption,
  estimateCurrentKm,
  finalDriveRatio,
  idleJetTarget,
  speedDeltaPct,
  torqueDeltaPct,
  type CarbMaterial,
  type CarbSetupType,
  type Cooling,
} from './calculators.ts';

export interface CalculatorScooter {
  current_km: number;
  avg_km_per_week: number | null;
  updated_at: string;
  engine_type: string | null;
}

export interface CalculatorFuelLog {
  liters: number;
  odometer_km: number;
  filled_at: string;
}

export interface CalculatorRun {
  max_speed_kmh: number | null;
  t0_50_s: number | null;
  gps_quality: string;
  started_at: string;
}

export interface CalculatorInput {
  scooter: CalculatorScooter;
  setup: Record<string, unknown> | null;
  fuelLogs: CalculatorFuelLog[];
  latestRun: CalculatorRun | null;
  now?: Date;
}

export interface CalculatorBlock {
  /** Klaar voor de prompt; leeg als er niets te berekenen valt. */
  block: string;
  /** Dezelfde regels als lijst, voor opslag in metadata. */
  lines: string[];
  /**
   * Sproeiervoorstel met de oude en de nieuwe waarde. De chat gebruikt dit om
   * meteen een ADD_TUNING_CHANGE voor te stellen. null = geen voorstel.
   */
  jetProposal: JetProposal | null;
}

export interface JetProposal {
  part: string;
  oldValue: string | null;
  newValue: string | null;
}

const fmt1 = (v: number): string => v.toFixed(1).replace('.', ',');
const fmt2 = (v: number): string => v.toFixed(2).replace('.', ',');

/** Leest een getal uit een numeriek veld of uit tekst zoals "92" of "8,5g". */
function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const match = value.replace(',', '.').match(/-?\d+(?:\.\d+)?/);
    if (!match) return null;
    const parsed = Number(match[0]);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Naaldclip 1–5, geteld vanaf boven. */
function parseClip(value: unknown): number | null {
  const n = num(value);
  if (n === null) return null;
  const rounded = Math.round(n);
  return rounded >= 1 && rounded <= 5 ? rounded : null;
}

/** "11/52", "11-52" of "11 x 52" → tandwielen. */
function parseGearing(value: unknown): { front: number; rear: number } | null {
  if (typeof value !== 'string') return null;
  const match = value.match(/(\d{1,2})\s*[/\-x:]\s*(\d{1,2})/i);
  if (!match) return null;
  const front = Number(match[1]);
  const rear = Number(match[2]);
  if (!Number.isFinite(front) || !Number.isFinite(rear) || front <= 0 || rear <= 0) return null;
  return { front, rear };
}

/** Blokfamilie voor de bougiecode, zoals ENGINE_FAMILIES in de app. */
function familyFor(engineType: string | null): string {
  const t = (engineType ?? '').toLowerCase();
  if (t.includes('am6')) return 'am6';
  if (t.includes('derbi')) return 'derbi';
  if (t.includes('piaggio') || t.includes('vespa')) return 'piaggio';
  if (t.includes('gy6') || t.includes('honda') || t.includes('kymco')) return 'honda';
  return 'onbekend';
}

function coolingFor(setup: Record<string, unknown> | null): Cooling {
  const block = String(setup?.bloktype ?? '').toLowerCase();
  return block.includes('water') ? 'LC' : 'AC';
}

function daysLabel(days: number | null): string {
  if (days === null) return '';
  if (days <= 0) return 'vandaag bijgewerkt';
  if (days === 1) return '1 dag geleden bijgewerkt';
  return `${days} dagen geleden bijgewerkt`;
}

export function buildCalculatorBlock(input: CalculatorInput): CalculatorBlock {
  const { scooter, setup } = input;
  const lines: string[] = [];
  let jetProposal: JetProposal | null = null;

  // ── Sproeier / carburateur ─────────────────────────────────────────
  const cc = num(setup?.cilinderinhoud_cc);
  const carbMm = num(setup?.carburateurmaat_mm);
  const mainJet = num(setup?.hoofdsproeier);
  const idleJet = num(setup?.stationairsproeier);
  const clip = parseClip(setup?.naaldpositie);

  if (cc !== null && carbMm !== null) {
    // Materiaal en gebruikstype staan niet in de setup; dezelfde defaults als
    // het Afstelscherm, en ze staan er expliciet als aanname bij.
    const material: CarbMaterial = 'ijzer';
    const setupType: CarbSetupType = 'sport';
    const cooling = coolingFor(setup);
    const advice = calculateCarbAdvice({
      cc,
      carbMm,
      material,
      setupType,
      cooling,
      engineFamilyId: familyFor(scooter.engine_type),
    });
    const center = Math.round((advice.jetLow + advice.jetHigh) / 2);
    // Alleen een voorstel als het midden echt anders is dan wat er nu in zit.
    if (mainJet !== center) {
      jetProposal = {
        part: 'Hoofdsproeier',
        oldValue: mainJet === null ? null : String(mainJet),
        newValue: String(center),
      };
    }

    const mounted: string[] = [];
    if (mainJet !== null) mounted.push(`hoofdsproeier ${mainJet}`);
    if (idleJet !== null) mounted.push(`stationairsproeier ${idleJet}`);
    if (clip !== null) mounted.push(`naaldclip ${clip}`);
    const mountedText =
      mounted.length > 0 ? `Gemonteerd: ${mounted.join(', ')}.` : 'Geen sproeiers in de setup ingevuld.';

    const parts = [
      `Sproeier/carburateur: ${mountedText} Startadvies bij ${cc} cc en ${fmt1(carbMm)} mm: ${advice.jetLow}–${advice.jetHigh} (midden ${center}), naaldclip ${advice.clip}, bougie ${advice.plug ?? 'onbekend'}, powerband ±${advice.powerbandRpm} rpm.`,
    ];
    if (mainJet !== null) {
      const delta = Math.round(mainJet - center);
      parts.push(
        delta === 0
          ? 'De gemonteerde hoofdsproeier zit op het midden van dat advies.'
          : `De gemonteerde hoofdsproeier zit ${Math.abs(delta)} ${delta > 0 ? 'stappen rijker' : 'stappen armer'} dan het midden van dat advies.`,
      );
    }
    if (idleJet !== null) {
      const target = idleJetTarget(mainJet ?? center);
      const delta = Math.round(idleJet - target);
      parts.push(
        delta === 0
          ? `De stationairsproeier zit op het richtpunt (${target}).`
          : `De stationairsproeier zit ${Math.abs(delta)} ${delta > 0 ? 'boven' : 'onder'} het richtpunt (${target}).`,
      );
    }
    parts.push(
      `Aanname bij dit advies: gietijzer, sport/straatgebruik, ${cooling === 'LC' ? 'watergekoeld' : 'luchtgekoeld'}.`,
    );
    lines.push(parts.join(' '));
  } else {
    lines.push(
      'Sproeier/carburateur: geen advies berekend — cilinderinhoud of carburateurmaat ontbreekt in de setup.',
    );
  }

  // ── Vertanding ─────────────────────────────────────────────────────
  const gearing = parseGearing(setup?.vertanding);
  if (gearing) {
    const ratio = finalDriveRatio(gearing.front, gearing.rear);
    const parts = [
      `Vertanding: ${gearing.front} tanden voor, ${gearing.rear} achter → verhouding ${fmt2(ratio)}.`,
    ];
    if (gearing.front > 10) {
      const shorterRatio = finalDriveRatio(gearing.front - 1, gearing.rear);
      parts.push(
        `Eén tand kleiner voor (${gearing.front - 1}/${gearing.rear}) geeft verhouding ${fmt2(shorterRatio)}: ${fmt1(torqueDeltaPct(ratio, shorterRatio))}% meer wielkoppel en ${fmt1(Math.abs(speedDeltaPct(ratio, shorterRatio)))}% minder snelheid bij gelijk toerental.`,
      );
      const measured = input.latestRun?.max_speed_kmh ?? null;
      if (measured !== null && measured > 0) {
        const predicted = measured * (ratio / shorterRatio);
        parts.push(
          `Met de gemeten top van ${fmt1(measured)} km/u wordt dat theoretisch ${fmt1(predicted)} km/u (lineair bij gelijk toerental, geen vermogensclaim).`,
        );
      }
    }
    if (input.latestRun?.max_speed_kmh != null) {
      parts.push(
        `Laatste GPS-meting: top ${fmt1(input.latestRun.max_speed_kmh)} km/u (kwaliteit ${input.latestRun.gps_quality}).`,
      );
    }
    lines.push(parts.join(' '));
  } else {
    lines.push('Vertanding: geen berekening — vul de vertanding in als "voor/achter", bijvoorbeeld 11/52.');
  }

  // ── Verbruik ───────────────────────────────────────────────────────
  const consumption = computeConsumption(input.fuelLogs);
  if (consumption.avgKmPerLiter !== null && consumption.avgLPer100km !== null) {
    const parts = [
      `Verbruik: gemiddeld 1 op ${fmt1(consumption.avgKmPerLiter)} (${fmt1(consumption.avgLPer100km)} L/100km) over ${consumption.count} tankbeurten.`,
    ];
    if (consumption.lastKmPerLiter !== null) {
      parts.push(`Laatste meting: 1 op ${fmt1(consumption.lastKmPerLiter)}.`);
    }
    lines.push(parts.join(' '));
  } else {
    lines.push(
      `Verbruik: nog geen berekening — er zijn minstens 2 tankbeurten met oplopende kilometerstand nodig (nu ${consumption.count}).`,
    );
  }

  // ── Kilometerstand-schatting ───────────────────────────────────────
  const estimate = estimateCurrentKm(
    {
      currentKm: scooter.current_km,
      avgKmPerWeek: scooter.avg_km_per_week,
      updatedAtIso: scooter.updated_at,
    },
    input.now ?? new Date(),
  );
  const anchor = daysLabel(estimate.daysSinceUpdate);
  if (estimate.isEstimated) {
    lines.push(
      `Kilometerstand: ${scooter.current_km} km, ${anchor}. Bij ${fmt1(scooter.avg_km_per_week ?? 0)} km/week is de schatting nu ${estimate.estimatedKm} km (+${estimate.addedKm} km)${estimate.capped ? ', gekapt op 26 weken' : ''}.`,
    );
  } else if (scooter.avg_km_per_week != null && scooter.avg_km_per_week > 0) {
    lines.push(
      `Kilometerstand: ${scooter.current_km} km, ${anchor}. Bij ${fmt1(scooter.avg_km_per_week)} km/week is de schatting nu ${estimate.estimatedKm} km (nog geen km toegevoegd).`,
    );
  } else {
    lines.push(
      `Kilometerstand: ${scooter.current_km} km${anchor ? `, ${anchor}` : ''}. Geen km-per-week ingesteld, dus geen schatting.`,
    );
  }

  return {
    block: lines.join('\n'),
    lines,
    jetProposal,
  };
}
