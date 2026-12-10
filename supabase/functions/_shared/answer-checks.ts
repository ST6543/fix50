/**
 * Controle op het antwoord van de AI, met dezelfde regels als de eval
 * (scripts/eval-chat.mjs):
 *   A. geen claim dat de database/tabel niets weet terwijl er bronnen zijn;
 *   C. geen oorzaak die door een bevestigde check al afvalt;
 *   E. geen vraag naar een check die de gebruiker al bevestigd heeft.
 *
 * De functie gebruikt dit om een fout antwoord één keer opnieuw te laten
 * genereren. Puur TypeScript (geen Deno-globals), dus met jest te testen.
 */
import type { Finding } from './findings.ts';

export type AnswerProblemCode = 'db_empty' | 'ruled_out' | 'confirmed_question';

export interface AnswerProblem {
  code: AnswerProblemCode;
  /** Korte uitleg voor het log en de herstelopdracht aan het model. */
  detail: string;
}

/** Zelfde patronen als DB_EMPTY in de eval. */
const DB_EMPTY: RegExp[] = [
  /(database|tabel|kennisbank|fix50[\s-]?(?:data|gegevens|records?))[^.!?]{0,60}\b(geen|niets|niet)\b/i,
  /\b(geen|niets)\b[^.!?]{0,30}\b(in|over)\b[^.!?]{0,15}(database|tabel|kennisbank)/i,
  /(staat|staan)[^.!?]{0,25}(niets|geen|niet)[^.!?]{0,25}(over|in)[^.!?]{0,15}(tabel|database|kennisbank)/i,
  /niet in (de|mijn|onze) (tabel|database|kennisbank)\b/i,
  /kan ik[^.!?]{0,30}niet (bepalen|vinden|achterhalen)[^.!?]{0,20}(database|tabel|kennisbank)/i,
];

/** Zelfde vrijstelling als DISMISSAL in de eval. */
const DISMISSAL =
  /\b(valt af|vallen af|uitgesloten|hoef|hoeft|niet meer|al rond|al aanwezig|al bekend|al gecontroleerd|al gemeten|al gedaan|al getest|is goed|zijn goed|in orde|komt aan|bekend|bevestigd|geen sprake|geen reden|hoeft niet|kan niet meer|is er al|zijn er al|dus dat is|dat klopt)\b/i;

const SENTENCE_SPLIT = /(?<=[.!?])\s+|\n+/;

export function splitSentences(text: string): string[] {
  return String(text)
    .split(SENTENCE_SPLIT)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Woorden waaraan je een bevestigde check herkent in een vraag. */
const FINDING_WORDS: Record<Finding['key'], RegExp> = {
  vonk: /\bvonk|\bvonkt/i,
  brandstof_tank: /\btank\b/i,
  brandstof_cilinder: /\bnat\b|\bdroog\b/i,
  compressie: /\bcompressie\b/i,
  startmotor: /\bstartmotor\b/i,
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Controleert één antwoord. `sources` is het aantal FIX50-records dat de
 * functie meetuurde; zonder bronnen mag het model best zeggen dat er niets is.
 */
export function checkAnswer(args: {
  message: string;
  /** Aantal FIX50-records dat is aangeleverd (0 = geen bronnen). */
  sourceCount: number;
  /** Checks die de gebruiker al bevestigd heeft. */
  findings: Finding[];
  /** Records die door die checks afvallen. */
  ruledOut: { problem: string; reason: string }[];
}): AnswerProblem[] {
  const problems: AnswerProblem[] = [];
  const sentences = splitSentences(args.message);

  // A. Claim dat de kennislaag leeg is.
  if (args.sourceCount > 0) {
    const claim = sentences.find((s) => DB_EMPTY.some((re) => re.test(s)));
    if (claim) problems.push({ code: 'db_empty', detail: claim.slice(0, 160) });
  }

  // C. Een oorzaak die al afvalt opnieuw noemen.
  for (const row of args.ruledOut) {
    const re = new RegExp(escapeRegExp(row.problem), 'i');
    const hit = sentences.find((s) => re.test(s) && !DISMISSAL.test(s));
    if (hit) {
      problems.push({ code: 'ruled_out', detail: `${row.problem} (${row.reason})` });
      break;
    }
  }

  // E. Opnieuw vragen naar een check die al bevestigd is.
  const questions = sentences.filter((s) => s.endsWith('?'));
  for (const finding of args.findings) {
    const words = FINDING_WORDS[finding.key];
    const hit = questions.find((q) => words.test(q));
    if (hit) {
      problems.push({ code: 'confirmed_question', detail: `${finding.label}: ${hit.slice(0, 120)}` });
      break;
    }
  }

  return problems;
}

/** Opdracht aan het model om het antwoord te herstellen. */
export function correctionPrompt(problems: AnswerProblem[]): string {
  const lines = problems.map((p) => {
    if (p.code === 'db_empty') {
      return '- Zeg niet dat de database, tabel of kennisbank niets weet: er zijn wel FIX50-records.';
    }
    if (p.code === 'ruled_out') {
      return `- Noem deze oorzaak niet meer als mogelijkheid: ${p.detail}.`;
    }
    return `- Vraag niet opnieuw naar een check die al bevestigd is: ${p.detail}.`;
  });
  return [
    'JE VORIGE ANTWOORD IS AFGEKEURD. Schrijf het hele antwoord opnieuw en herstel deze punten:',
    ...lines,
    'Houd dezelfde opbouw aan: eerst kort wat er bekend is, dan de mogelijke oorzaken uit de FIX50-records, en sluit af met precies één volgende stap.',
  ].join('\n');
}
