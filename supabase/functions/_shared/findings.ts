/**
 * Vastgestelde checks uit het gesprek — de redeneerlaag onder de diagnose-chat.
 *
 * Waarom deze module: een gebruiker zegt meestal al wat hij gecontroleerd heeft
 * ("ik heb vonk en er zit benzine in de tank, maar hij start niet"). Zonder deze
 * laag herhaalt de AI die check of zegt hij dat de database er niets over heeft.
 * Hier leiden we deterministisch af:
 *   1. wat de gebruiker al zeker weet (en hoe sterk dat bewijs is),
 *   2. welke FIX50-oorzaken daarmee afvallen,
 *   3. welke check logisch volgt — volgens de FIX50-volgorde
 *      brandstof → vonk → compressie (zie docs/playstore-launchpack.md).
 *
 * Puur TypeScript (geen Deno-globals), dus dezelfde code is met jest te testen.
 * De module verzint geen technische feiten: hij leest alleen wat de gebruiker
 * schreef en koppelt dat aan de checks die de FIX50-diagnoserecords zelf noemen.
 */

export type CheckState = 'aanwezig' | 'zwak' | 'afwezig';

export type FindingKey =
  | 'vonk'
  | 'brandstof_tank'
  | 'brandstof_cilinder'
  | 'compressie'
  | 'startmotor';

export interface Finding {
  key: FindingKey;
  /** Korte regel voor in het antwoord, bijv. "Vonk". */
  label: string;
  state: CheckState;
  /** Wat deze staat wel en niet bewijst — voorkomt overinterpretatie door het model. */
  meaning: string;
}

const STATE_LABEL: Record<CheckState, string> = {
  aanwezig: 'aanwezig / gecontroleerd',
  zwak: 'zwak / twijfelachtig',
  afwezig: 'afwezig / niet in orde',
};

/** Korte vorm voor de verplichte beginsamenvatting. */
const SUMMARY_STATE: Record<CheckState, string> = {
  aanwezig: 'is bevestigd',
  zwak: 'is twijfelachtig',
  afwezig: 'is niet in orde',
};

function vonkState(t: string): CheckState | null {
  if (/\b(geen|niet\s+echt\s+een)\s+(vonk|vonken)\b/.test(t)) return 'afwezig';
  if (/\bvonkt\s+(niet|nauwelijks|niet\s+goed)\b/.test(t)) return 'afwezig';
  if (/\bniet\s+(vonken|vonkt)\b/.test(t)) return 'afwezig';
  if (/\bvonk\s+(is\s+)?(weg|foetsie|verdwenen)\b/.test(t)) return 'afwezig';
  if (/\bzwakke?\s+vonk\b/.test(t) || /\bvonk\s+(is\s+)?zwak\b/.test(t)) return 'zwak';
  if (/\b(vonk|vonkt|vonken)\b/.test(t)) return 'aanwezig';
  return null;
}

function brandstofTankState(t: string): CheckState | null {
  if (/\b(geen|nauwelijks)\s+(benzine|brandstof)\b/.test(t)) return 'afwezig';
  if (/\btank\s+(is\s+)?(leeg|droog)\b/.test(t) || /\blege\s+tank\b/.test(t)) return 'afwezig';
  if (/\b(benzine|brandstof)\b/.test(t)) return 'aanwezig';
  return null;
}

function brandstofCilinderState(t: string): CheckState | null {
  if (/\bbougie\s+(is\s+)?(nat|vochtig)\b/.test(t) || /\bnatte\s+bougie\b/.test(t)) return 'aanwezig';
  if (/\bverzuipt?\b|\bverzopen\b/.test(t)) return 'aanwezig';
  if (/\bbougie\s+(is\s+)?droog\b/.test(t) || /\bdroge\s+bougie\b/.test(t)) return 'afwezig';
  return null;
}

function compressieState(t: string): CheckState | null {
  if (/\bgeen\s+compressie\b/.test(t)) return 'afwezig';
  if (/\bcompressie\s+(is\s+)?(weg|laag|slecht|te\s+laag)\b/.test(t)) return 'afwezig';
  if (/\bcompressie\s+(is\s+)?(goed|ok|in\s+orde|prima)\b/.test(t)) return 'aanwezig';
  if (/\bgoede\s+compressie\b/.test(t)) return 'aanwezig';
  return null;
}

function startmotorState(t: string): CheckState | null {
  if (/\bstartmotor\s+(draait|gaat)\s+niet\b/.test(t)) return 'afwezig';
  if (/\bstartmotor\s+doet\s+(niks|niets)\b/.test(t)) return 'afwezig';
  if (/\bstartmotor\s+(draait|gaat\s+rond|slaat\s+rond)\b/.test(t)) return 'aanwezig';
  if (/\bhij\s+draait\s+rond\b/.test(t)) return 'aanwezig';
  return null;
}

const MEANING: Record<FindingKey, Record<CheckState, string>> = {
  vonk: {
    aanwezig:
      'Er is een vonk: oorzaken die alleen op een ontbrekende vonk berusten vallen af. Een zwakke vonk onder belasting is hiermee nog niet uitgesloten.',
    zwak: 'De vonk is zwak: de ontsteking is nog niet uitgesloten, maar ook niet bevestigd.',
    afwezig: 'Geen vonk: ontsteking en het elektrische circuit zijn het eerste spoor.',
  },
  brandstof_tank: {
    aanwezig:
      'Er zit brandstof in de tank. Let op: dat bewijst niet dat brandstof de cilinder bereikt (filter, kraantje, vlotter, sproeier).',
    zwak: 'Brandstof is onzeker: controleer eerst of er echt brandstof in de tank zit.',
    afwezig: 'De tank is leeg of er is geen brandstof: eerst brandstof aanvullen.',
  },
  brandstof_cilinder: {
    aanwezig:
      'De bougie is nat: brandstof bereikt de cilinder, dus brandstoftoevoer (filter, slang, kraantje, vlotter) valt af.',
    zwak: 'De bougie is twijfelachtig nat: herhaal de controle na een startpoging.',
    afwezig: 'De bougie is droog: er komt geen brandstof in de cilinder; zoek in de brandstoftoevoer.',
  },
  compressie: {
    aanwezig: 'Compressie is gemeten en goed: zuiger/veren en pakkingen vallen af.',
    zwak: 'Compressie is twijfelachtig: een echte compressietest geeft zekerheid.',
    afwezig: 'Geen of lage compressie: motorintern (zuiger, veren, pakkingen) is het spoor.',
  },
  startmotor: {
    aanwezig:
      'De startmotor draait de motor rond: accu, startrelais en startknop zijn geen hoofdoorzaak meer.',
    zwak: 'De startmotor draait twijfelachtig rond: accu/relais blijven verdacht.',
    afwezig: 'De startmotor draait niet rond: eerst het startcircuit (accu, relais, startknop).',
  },
};

const LABEL: Record<FindingKey, string> = {
  vonk: 'Vonk',
  brandstof_tank: 'Brandstof in de tank',
  brandstof_cilinder: 'Brandstof in de cilinder (bougie nat/droog)',
  compressie: 'Compressie',
  startmotor: 'Startmotor draait rond',
};

/** Canonieke volgorde: houdt prompt en opgeslagen dossier stabiel. */
export const FINDING_ORDER: FindingKey[] = [
  'vonk',
  'brandstof_tank',
  'brandstof_cilinder',
  'compressie',
  'startmotor',
];

/** Eén bevestigde check zoals hij in het scooter-dossier staat. */
export interface StoredFinding {
  state: CheckState;
  /** Wanneer deze stand voor het eerst bevestigd is (ISO-datum). */
  at: string;
}

/** Het opgeslagen dossier: alleen bekende sleutels, geen vrije JSON. */
export type StoredFindings = Partial<Record<FindingKey, StoredFinding>>;

export function makeFinding(key: FindingKey, state: CheckState): Finding {
  return { key, label: LABEL[key], state, meaning: MEANING[key][state] };
}

/** Zet opgeslagen JSON om naar findings; onbekende sleutels en staten vallen weg. */
export function findingsFromStored(stored: unknown): Finding[] {
  if (!stored || typeof stored !== 'object') return [];
  const out: Finding[] = [];
  for (const key of FINDING_ORDER) {
    const entry = (stored as Record<string, unknown>)[key];
    if (!entry || typeof entry !== 'object') continue;
    const state = (entry as { state?: unknown }).state;
    if (state !== 'aanwezig' && state !== 'zwak' && state !== 'afwezig') continue;
    out.push(makeFinding(key, state));
  }
  return out;
}

/**
 * Dossier + dit gesprek: wat de gebruiker nu zegt wint, de volgorde blijft
 * canoniek zodat prompt en antwoord niet per beurt van vorm veranderen.
 */
export function mergeFindings(persisted: Finding[], current: Finding[]): Finding[] {
  const byKey = new Map<FindingKey, Finding>();
  for (const f of persisted) byKey.set(f.key, f);
  for (const f of current) byKey.set(f.key, f);
  return FINDING_ORDER.filter((key) => byKey.has(key)).map((key) => byKey.get(key)!);
}

/** Alleen de checks uit het dossier die in dit gesprek niet genoemd zijn. */
export function carriedOverFindings(persisted: Finding[], current: Finding[]): Finding[] {
  const mentioned = new Set(current.map((f) => f.key));
  return persisted.filter((f) => !mentioned.has(f.key));
}

/**
 * Bewaart de checks met het moment waarop ze bevestigd zijn. Blijft de stand
 * gelijk, dan blijft het oude tijdstip staan; verandert hij, dan is het nu.
 */
export function findingsToStored(
  findings: Finding[],
  previous: StoredFindings,
  nowIso: string,
): StoredFindings {
  const out: StoredFindings = {};
  for (const f of findings) {
    const prev = previous[f.key];
    out[f.key] = { state: f.state, at: prev && prev.state === f.state ? prev.at : nowIso };
  }
  return out;
}

/**
 * Vervolgvraag zonder nieuwe klacht ("en nu?", "wat was de volgende stap?"):
 * het dossier mag dan meepraten, ook in een nieuw gesprek.
 */
export function isDiagnosisFollowUp(texts: string[]): boolean {
  return texts.some((raw) =>
    /\b(en nu|wat nu|volgende (stap|check)|wat was|verder|nog steeds|helpt niet|werkte niet|al geprobeerd)\b/i.test(
      (raw ?? '').toLowerCase(),
    ),
  );
}

/**
 * Leest de checks uit de gebruikersberichten (oudste eerst). De laatste
 * vermelding wint: zegt iemand eerst "geen vonk" en later "vonk is er", dan
 * geldt de laatste stand.
 */
export function extractFindings(texts: string[]): Finding[] {
  const found = new Map<FindingKey, CheckState>();
  for (const raw of texts) {
    const t = (raw ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const read: Array<[FindingKey, CheckState | null]> = [
      ['vonk', vonkState(t)],
      ['brandstof_tank', brandstofTankState(t)],
      ['brandstof_cilinder', brandstofCilinderState(t)],
      ['compressie', compressieState(t)],
      ['startmotor', startmotorState(t)],
    ];
    for (const [key, state] of read) {
      if (state) found.set(key, state);
    }
  }
  return [...found.entries()].map(([key, state]) => ({
    key,
    label: LABEL[key],
    state,
    meaning: MEANING[key][state],
  }));
}

/** "hij start niet", "krijg hem niet aan", "slaat niet aan" → startklacht. */
export function hasStartComplaint(texts: string[]): boolean {
  return texts.some((raw) => {
    const t = (raw ?? '').toLowerCase();
    return (
      // "start niet", maar ook "start nog steeds niet" / "start moeilijk koud".
      /\bstart(t|en)?\b[^.!?]{0,25}\b(niet|moeilijk|slecht)\b/.test(t) ||
      /\bniet\s+(aan\s+de\s+praat|aangeslagen|gestart)\b/.test(t) ||
      /\bslaat\s+niet\s+aan\b/.test(t) ||
      /\bkrijg\s+(hem|haar|mijn\s+\w+)\s+niet\s+aan\b/.test(t)
    );
  });
}

/**
 * Waarom een FIX50-record niet meer past bij wat de gebruiker al weet.
 * null = het record blijft een geldige mogelijkheid.
 */
export function isRuledOut(problem: string, findings: Finding[]): string | null {
  const p = problem.toLowerCase();
  const state = (key: FindingKey) => findings.find((f) => f.key === key)?.state;

  if (state('vonk') === 'aanwezig' && /geen vonk|zwakke vonk|vonk valt weg/.test(p)) {
    return 'vonk is al aanwezig';
  }
  if (
    state('brandstof_cilinder') === 'aanwezig' &&
    /brandstoffilter|brandstofslang|vlotter|geen brandstof|kraantje|tank\s+(is\s+)?leeg/.test(p)
  ) {
    return 'brandstof bereikt de cilinder (bougie nat)';
  }
  if (
    state('compressie') === 'aanwezig' &&
    /zuigerveren versleten|zuiger versleten|compressie/.test(p)
  ) {
    return 'compressie is al gemeten als goed';
  }
  if (
    state('startmotor') === 'aanwezig' &&
    /startmotor draait niet|startmotor draait zwak|startrelais|startknop|remschakelaar/.test(p)
  ) {
    return 'de startmotor draait al rond';
  }
  return null;
}

/** Splitst de records in "past nog" en "valt af door een bevestigde check". */
export function filterRuledOut<T extends { problem: string }>(
  rows: T[],
  findings: Finding[],
): { kept: T[]; removed: { problem: string; reason: string }[] } {
  const kept: T[] = [];
  const removed: { problem: string; reason: string }[] = [];
  for (const row of rows) {
    const reason = isRuledOut(row.problem, findings);
    if (reason) removed.push({ problem: row.problem, reason });
    else kept.push(row);
  }
  return { kept, removed };
}

/** De stap in de FIX50-keten die nu hoort; één bron voor hint én knoppen. */
export type NextCheckKind =
  | 'fuel_tank'
  | 'start_circuit'
  | 'fuel_supply'
  | 'ignition'
  | 'spark_quality'
  | 'plug_wet'
  | 'spark'
  | 'compression'
  | 'air_intake'
  | 'none';

/** Bepaalt de volgende check in de volgorde brandstof → vonk → compressie. */
export function nextCheckKind(
  findings: Finding[],
  opts: { startComplaint: boolean },
): NextCheckKind {
  if (!opts.startComplaint) return 'none';
  const state = (key: FindingKey) => findings.find((f) => f.key === key)?.state;

  if (state('brandstof_tank') === 'afwezig') return 'fuel_tank';
  if (state('startmotor') === 'afwezig') return 'start_circuit';
  if (state('brandstof_cilinder') === 'afwezig') return 'fuel_supply';
  if (state('vonk') === 'afwezig') return 'ignition';
  if (state('vonk') === 'zwak') return 'spark_quality';
  if (state('brandstof_cilinder') !== 'aanwezig') return 'plug_wet';
  // Vonk nooit genoemd? Dan is dat de grootste open vraag. Compressie en de
  // luchtinlaat komen pas na de vonk in de FIX50-volgorde.
  if (state('vonk') !== 'aanwezig') return 'spark';
  if (state('compressie') !== 'aanwezig') return 'compression';
  return 'air_intake';
}

const NEXT_CHECK_HINT: Record<NextCheckKind, string | null> = {
  fuel_tank:
    'Vul eerst brandstof bij en probeer opnieuw (FIX50-volgorde: brandstof → vonk → compressie).',
  start_circuit:
    'Controleer eerst het startcircuit: accu, startrelais en startknop (FIX50-records onder Startsysteem).',
  fuel_supply:
    'Zoek in de brandstoftoevoer: brandstoffilter, slang/kraantje en vlotter (FIX50-records onder Brandstof).',
  ignition:
    'Zoek in de ontsteking: bougie, bougiedop, kabel en CDI/ontstekingsspoel (FIX50-records onder Ontsteking).',
  spark_quality:
    'Controleer eerst bougie en bougiedop: een zwakke vonk is nog niet uitgesloten.',
  plug_wet:
    'Vraag of de bougie nat of droog is na een startpoging: nat = brandstof komt aan, droog = brandstoftoevoer.',
  spark:
    'Vraag eerst of de bougie vonkt: trek de bougie eruit, houd hem tegen het blok en start. Geen vonk = zoek het in de ontsteking (bougie, bougiedop, kabel, CDI).',
  compression:
    'Stel een compressietest voor (FIX50-record "Zuigerveren versleten" noemt deze meting): vonk en brandstof zijn er al.',
  air_intake:
    'Vonk, brandstof en compressie zijn gecontroleerd; kijk naar de luchtinlaat (FIX50-records onder Luchtinlaat).',
  none: null,
};

/**
 * De ene check die logisch volgt, in de FIX50-volgorde brandstof → vonk →
 * compressie. Geeft null als het geen startklacht is of als alles al bekend is.
 */
export function nextCheckHint(
  findings: Finding[],
  opts: { startComplaint: boolean },
): string | null {
  return NEXT_CHECK_HINT[nextCheckKind(findings, opts)];
}

/**
 * Woorden waaraan je ziet dat een antwoord de voorgeschreven check echt noemt.
 * Bewust smal: een losse vermelding van "ontsteking" telt niet als vonk-test.
 */
const NEXT_CHECK_MATCHER: Record<NextCheckKind, RegExp> = {
  fuel_tank: /\btank\b|bijvullen|aftanken/i,
  start_circuit: /startmotor|startrelais|startknop/i,
  fuel_supply: /brandstoffilter|brandstofslang|kraantje|vlotter|brandstoftoevoer|doorstroming/i,
  ignition: /bougie|bougiedop|bougiekabel|\bcdi\b|bobine|ontstekingsspoel|pickup/i,
  spark_quality: /vonk|bougie/i,
  plug_wet: /\bnat\b|\bdroog\b/i,
  spark: /vonk/i,
  compression: /compressie/i,
  air_intake: /luchtfilter|luchtinlaat|airbox|valse lucht|inlaat/i,
  none: /.*/,
};

/** De voorgeschreven check als sluitzin, klaar om in het antwoord te zetten. */
export function nextCheckStep(kind: NextCheckKind): string | null {
  const hint = NEXT_CHECK_HINT[kind];
  if (!hint) return null;
  return `Volgende FIX50-check: ${hint.charAt(0).toLowerCase()}${hint.slice(1)}`;
}

/**
 * Volgt het antwoord de voorgeschreven check? Alleen de laatste zinnen tellen:
 * daar staat de volgende stap. Een record eerder in de tekst telt niet mee.
 */
export function followsNextCheck(text: string, kind: NextCheckKind): boolean {
  if (kind === 'none') return true;
  const sentences = text.trim().split(/(?<=[.!?])\s+/);
  const closing = sentences.slice(-2).join(' ');
  return NEXT_CHECK_MATCHER[kind].test(closing);
}

/**
 * Zorgt dat het antwoord eindigt met de voorgeschreven check. Kiest het model
 * een eigen record (bijv. ontstekingstiming terwijl de luchtinlaat hoort), dan
 * vervangt deze functie de laatste zin door de check uit de FIX50-volgorde.
 */
export function enforceNextCheck(text: string, kind: NextCheckKind): string {
  if (kind === 'none' || followsNextCheck(text, kind)) return text;
  const step = nextCheckStep(kind);
  if (!step) return text;
  const sentences = text.trim().split(/(?<=[.!?])\s+/);
  if (sentences.length === 0) return step;
  return [...sentences.slice(0, -1), step].join(' ').trim();
}

/** Een tikbare knop: label op het scherm, message is wat er verstuurd wordt. */
export interface CheckOption {
  label: string;
  message: string;
}

/**
 * Korte regel over de bevestigde checks, voor het terugval-antwoord zonder AI.
 * Leeg als de gebruiker nog niets noemde.
 */
export function formatFindingsForFallback(findings: Finding[]): string {
  if (findings.length === 0) return '';
  const parts = findings.map((f) => `${f.label.toLowerCase()} ${SUMMARY_STATE[f.state]}`);
  return `Wat je al noemde: ${parts.join(', ')}.`;
}

/**
 * Antwoorden die de gebruiker met één tik kan geven. De message-tekst is zo
 * gekozen dat extractFindings hem herkent, zodat de check ook echt wordt
 * vastgelegd in plaats van alleen als losse tekst in het gesprek te staan.
 */
const NEXT_CHECK_OPTIONS: Record<NextCheckKind, CheckOption[]> = {
  fuel_tank: [
    { label: 'Tank is leeg', message: 'De tank is leeg.' },
    { label: 'Er zit benzine in', message: 'Er zit benzine in de tank.' },
  ],
  start_circuit: [
    { label: 'Startmotor draait rond', message: 'De startmotor draait rond.' },
    { label: 'Startmotor draait niet', message: 'De startmotor draait niet.' },
  ],
  fuel_supply: [
    {
      label: 'Filter en slang zijn schoon',
      message: 'Het brandstoffilter en de slang zien er schoon uit.',
    },
    {
      label: 'Ik zie een knik of verstopping',
      message: 'Ik zie een knik of verstopping in de brandstoftoevoer.',
    },
  ],
  ignition: [
    {
      label: 'Bougiedop en kabel zijn heel',
      message: 'De bougiedop en bougiekabel zien er heel uit.',
    },
    {
      label: 'Bougiedop of kabel is beschadigd',
      message: 'De bougiedop of bougiekabel is beschadigd.',
    },
  ],
  spark_quality: [
    {
      label: 'Nieuwe bougie geprobeerd',
      message: 'Ik heb een nieuwe bougie geprobeerd, de vonk is nog zwak.',
    },
    { label: 'Bougiedop ziet er slecht uit', message: 'De bougiedop ziet er slecht uit.' },
  ],
  plug_wet: [
    { label: 'Bougie is nat', message: 'De bougie is nat.' },
    { label: 'Bougie is droog', message: 'De bougie is droog.' },
  ],
  spark: [
    { label: 'De bougie vonkt', message: 'De bougie vonkt.' },
    { label: 'Geen vonk', message: 'Er is geen vonk.' },
  ],
  compression: [
    { label: 'Compressie is goed', message: 'De compressie is goed.' },
    { label: 'Compressie is laag', message: 'De compressie is laag.' },
  ],
  air_intake: [
    { label: 'Luchtfilter is schoon', message: 'Het luchtfilter is schoon.' },
    { label: 'Luchtfilter is vies of nat', message: 'Het luchtfilter is vies of nat.' },
  ],
  none: [],
};

export function nextCheckOptions(
  findings: Finding[],
  opts: { startComplaint: boolean },
): CheckOption[] {
  return NEXT_CHECK_OPTIONS[nextCheckKind(findings, opts)];
}

/** Leesbare sectie voor de systeemprompt (leeg = geen checks genoemd). */
export function formatFindingsForPrompt(
  findings: Finding[],
  removed: { problem: string; reason: string }[] = [],
  nextCheck: string | null = null,
  /** Checks die uit een eerder gesprek komen (dossier), niet uit deze beurt. */
  carriedKeys: FindingKey[] = [],
): string {
  if (findings.length === 0 && removed.length === 0 && !nextCheck) return '';
  const carried = new Set(carriedKeys);
  const lines: string[] = [];
  if (findings.length > 0) {
    lines.push('VASTGESTELDE CHECKS (de gebruiker noemde dit zelf — dit is je startpunt):');
    for (const f of findings) {
      lines.push(
        `- ${f.label}: ${STATE_LABEL[f.state]} — ${f.meaning}${
          carried.has(f.key) ? ' (uit een eerder gesprek over deze scooter)' : ''
        }`,
      );
    }
  } else {
    lines.push('VASTGESTELDE CHECKS: geen — de gebruiker heeft nog niets gecontroleerd.');
  }
  if (removed.length > 0) {
    lines.push('');
    lines.push('VALT AF DOOR DEZE CHECKS (noem deze niet meer als mogelijkheid):');
    for (const r of removed) lines.push(`- ${r.problem} (${r.reason})`);
  }
  if (nextCheck) {
    lines.push('');
    lines.push(`VOLGENDE CHECK (gebruik dit als je ene vraag): ${nextCheck}`);
  }
  // Bij een dossier is de eerste zin geen vrije keuze: de gebruiker moet meteen
  // zien wat er al bekend is. De inhoud komt uit de checks, niet uit het model.
  if (carried.size > 0 && findings.length > 0) {
    const summary = findings
      .map((f) => `${f.label.toLowerCase()} ${SUMMARY_STATE[f.state]}`)
      .join(', ');
    lines.push('');
    lines.push(
      `BEGINSAMENVATTING (verplicht: je eerste zin gaat hierover, in je eigen woorden): ${summary}${
        nextCheck ? '; de check hieronder staat nog open.' : '.'
      }`,
    );
  }
  return lines.join('\n');
}
