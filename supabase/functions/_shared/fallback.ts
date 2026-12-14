/**
 * Terugval-antwoord als de AI-call niet lukt: geen key, 429, timeout, netwerk
 * of een antwoord dat niet door het schema komt.
 *
 * De chat blijft bruikbaar. De gebruiker ziet:
 *   1. de checks die hij zelf al noemde;
 *   2. de getallen die de server al berekend had;
 *   3. de best passende FIX50-records;
 *   4. de ene check die volgens de FIX50-volgorde nu hoort.
 *
 * Alles komt uit wat de server al had. Er wordt niets geschat of verzonnen.
 * Puur TypeScript (geen Deno-globals), dus met jest te testen.
 */
import type { Finding } from './findings.ts';
import {
  formatFindingsForFallback,
  nextCheckStep,
  type NextCheckKind,
} from './findings.ts';

export interface FallbackRow {
  problem: string;
  symptoms?: string | null;
  causes?: string | null;
  solution?: string | null;
}

export interface FallbackArgs {
  /** De vraag van de gebruiker; bepaalt welke rekenregels meegaan. */
  message: string;
  /** Relevante FIX50-records, beste eerst. */
  rows: FallbackRow[];
  /** Checks die de gebruiker noemde (dossier + dit gesprek). */
  findings?: Finding[];
  /** Regels uit REKENTOOLS, zoals ze ook in de prompt staan. */
  calcLines?: string[];
  /** De voorgeschreven volgende check; 'none' = geen. */
  nextCheck?: NextCheckKind;
}

/**
 * Welke rekenregel hoort bij de vraag. Zonder onderwerp gaat er geen regel mee:
 * een lijst getallen waar niet naar gevraagd is, leest als ruis.
 */
const CALC_TOPICS: { prefix: string; pattern: RegExp }[] = [
  { prefix: 'Sproeier/carburateur', pattern: /sproeier|carburateur|stationair|naald|clip|afstel/i },
  { prefix: 'Vertanding', pattern: /vertanding|tandwiel|overbrenging/i },
  { prefix: 'Verbruik', pattern: /verbruik|liter|1 op|zuinig/i },
  { prefix: 'Kilometerstand', pattern: /kilometer|\bkm\b/i },
];

/** De rekenregels die bij deze vraag passen, in de volgorde van REKENTOOLS. */
export function pickCalculatorLines(lines: string[], message: string, max = 2): string[] {
  const wanted = CALC_TOPICS.filter((topic) => topic.pattern.test(message)).map(
    (topic) => topic.prefix,
  );
  if (wanted.length === 0) return [];
  const picked = lines.filter((line) => wanted.some((prefix) => line.startsWith(prefix)));
  return [...new Set(picked)].slice(0, max);
}

const MAX_ROWS = 3;

/** Bouwt het antwoord dat de gebruiker ziet als de AI niet meewerkt. */
export function buildFallbackAnswer(args: FallbackArgs): string {
  const lines: string[] = [
    'Ik kan de AI-assistent nu niet bereiken. Je gegevens zijn er wel, dus dit kan ik je al geven.',
  ];

  const findingsLine = formatFindingsForFallback(args.findings ?? []);
  if (findingsLine) lines.push('', findingsLine);

  const calc = pickCalculatorLines(args.calcLines ?? [], args.message);
  if (calc.length > 0) {
    lines.push('', 'Berekend uit je eigen gegevens:');
    for (const line of calc) lines.push(`• ${line}`);
  }

  if (args.rows.length > 0) {
    lines.push('', 'Deze FIX50-diagnoses passen nog het meest bij je klacht:');
    for (const row of args.rows.slice(0, MAX_ROWS)) {
      lines.push('');
      lines.push(`• ${row.problem}${row.symptoms ? ` — ${row.symptoms}` : ''}`);
      if (row.causes) lines.push(`  Mogelijke oorzaak: ${row.causes}`);
      if (row.solution) lines.push(`  Oplossing: ${row.solution}`);
    }
  } else {
    lines.push(
      '',
      'Ik kan dit op basis van de beschikbare FIX50-gegevens nog niet betrouwbaar bepalen. ' +
        'Kun je iets meer vertellen, bijvoorbeeld of de motor start en of het probleem koud of warm optreedt?',
    );
  }

  const step = args.nextCheck ? nextCheckStep(args.nextCheck) : null;
  lines.push('');
  if (step) {
    // De voorgeschreven check staat altijd achteraan: dat is de ene stap die telt.
    lines.push(step);
  } else {
    lines.push(
      'Controleer eerst wat je zelf veilig kunt zien, en deel het resultaat hier voor een gerichtere diagnose.',
    );
  }

  return lines.join('\n');
}
