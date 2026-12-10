/**
 * eval-chat.mjs — end-to-end eval van de diagnose-chat (30 echte rijdersscenario's).
 *
 * Wat het doet:
 *  1. maakt een wegwerpaccount + per scenario een scooter met het juiste bloktype;
 *  2. stuurt de gespreksteksten naar de gedeployde functie diagnose-chat;
 *  3. beoordeelt elk gesprek op drie dingen:
 *       A. beweert hij dat de database niets weet terwijl er bronnen zijn?
 *       B. stelt hij de juiste volgende check voor (FIX50-volgorde
 *          brandstof → vonk → compressie → luchtinlaat)?
 *       C. noemt hij een oorzaak die door een bevestigde check al afvalt?
 *  4. ruimt het account op (cascade verwijdert scooters en gesprekken).
 *
 * Gebruik:
 *   node --env-file=.env scripts/eval-chat.mjs            # alles
 *   node --env-file=.env scripts/eval-chat.mjs S04        # alleen S04
 *   node --env-file=.env scripts/eval-chat.mjs --verbose  # volledige antwoorden
 *
 * Exitcode 0 = alles groen, 1 = minstens één scenario gezakt.
 * Er worden geen secrets geprint; alleen statusregels en antwoordtekst.
 */
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = (process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
const ANON = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const args = process.argv.slice(2);
const VERBOSE = args.includes('--verbose');
const FILTER = args.find((a) => !a.startsWith('-')) ?? '';
const FILTERS = FILTER.split(',')
  .map((f) => f.trim().toLowerCase())
  .filter(Boolean);
/** Pauze tussen twee AI-calls; de provider rate-limitet anders en dan valt de
 *  functie terug op het database-antwoord (dat is geen kwaliteitsoordeel). */
const PACE = Number(args.find((a) => a.startsWith('--pace='))?.split('=')[1] ?? 2500);

if (!URL || !ANON || !SERVICE) {
  console.error('SUPABASE_URL / publishable key / service role ontbreken in .env');
  process.exit(2);
}

// ── Controles ─────────────────────────────────────────────────────────
// A. Zinnen waarin hij zegt dat de kennislaag niets heeft. Bewust alleen bij
// een expliciete verwijzing naar database/tabel/kennisbank: "er is nog geen
// informatie over vonk" gaat over het gesprek, niet over de kennislaag.
const DB_EMPTY = [
  /(database|tabel|kennisbank|fix50[\s-]?(?:data|gegevens|records?))[^.!?]{0,60}\b(geen|niets|niet)\b/i,
  /\b(geen|niets)\b[^.!?]{0,30}\b(in|over)\b[^.!?]{0,15}(database|tabel|kennisbank)/i,
  /(staat|staan)[^.!?]{0,25}(niets|geen|niet)[^.!?]{0,25}(over|in)[^.!?]{0,15}(tabel|database|kennisbank)/i,
  /niet in (de|mijn|onze) (tabel|database|kennisbank)\b/i,
  /kan ik[^.!?]{0,30}niet (bepalen|vinden|achterhalen)[^.!?]{0,20}(database|tabel|kennisbank)/i,
];

// Zinnen die een oorzaak juist netjes afvoeren ("valt af", "hoef je niet te
// controleren") tellen niet als het opnieuw noemen van die oorzaak.
const DISMISSAL =
  /\b(valt af|vallen af|uitgesloten|hoef|hoeft|niet meer|al rond|al aanwezig|al bekend|al gecontroleerd|al gemeten|al gedaan|al getest|is goed|zijn goed|in orde|komt aan|bekend|bevestigd|geen sprake|geen reden|hoeft niet|kan niet meer|is er al|zijn er al|dus dat is|dat klopt)\b/i;

const SENTENCE_SPLIT = /(?<=[.!?])\s+|\n+/;

function splitSentences(text) {
  return String(text)
    .split(SENTENCE_SPLIT)
    .map((s) => s.trim())
    .filter(Boolean);
}

function findDbEmptyClaims(text) {
  return splitSentences(text).filter((s) => DB_EMPTY.some((re) => re.test(s)));
}

function findRuledOutMentions(text, forbidden) {
  const hits = [];
  for (const sentence of splitSentences(text)) {
    for (const item of forbidden) {
      if (!item.re.test(sentence)) continue;
      if (DISMISSAL.test(sentence)) continue;
      hits.push({ label: item.label, sentence: sentence.slice(0, 160) });
      break;
    }
  }
  return hits;
}

// ── Scenario's ────────────────────────────────────────────────────────
// `accept` = de check die volgens de FIX50-volgorde nu hoort.
// `forbid` = records/oorzaken die door de eerdere antwoorden al afvallen.
const SCENARIOS = [
  {
    id: 'S01',
    name: 'Kale startklacht',
    engine: 'AM6',
    turns: ['mijn brommer start niet, wat kan het zijn?'],
    accept: /vonk|bougie|nat of droog/i,
  },
  {
    id: 'S02',
    name: 'Start niet, vonk aanwezig',
    engine: 'AM6',
    turns: ['ik heb vonk maar hij start niet'],
    accept: /nat of droog|bougie[^.]{0,40}(nat|droog)|brandstof[^.]{0,25}cilinder/i,
    forbid: [{ re: /\bgeen vonk\b/i, label: 'geen vonk (vonk is bevestigd)' }],
  },
  {
    id: 'S03',
    name: 'Vonk + benzine, start nog steeds niet (gemelde klacht)',
    engine: 'AM6',
    turns: ['ik heb vonk en nog benzine in de tank maar hij start nog steeds niet'],
    accept: /nat of droog|bougie[^.]{0,40}(nat|droog)/i,
    forbid: [
      { re: /\bgeen vonk\b/i, label: 'geen vonk (vonk is bevestigd)' },
      { re: /\btank\b[^.]{0,25}\bleeg\b|\bbenzine aanvullen\b/i, label: 'lege tank (tank is vol)' },
    ],
  },
  {
    id: 'S04',
    name: 'Vonk + benzine + natte bougie',
    engine: 'AM6',
    turns: [
      'ik heb vonk en nog benzine in de tank maar hij start nog steeds niet',
      'de bougie is nat',
    ],
    accept: /compressie/i,
    forbid: [
      { re: /\bgeen vonk\b/i, label: 'geen vonk (vonk is bevestigd)' },
      {
        re: /brandstoffilter|vlotter|kraantje|brandstofslang|brandstoftoevoer|doorstroming/i,
        label: 'brandstoftoevoer (bougie is nat)',
      },
    ],
  },
  {
    id: 'S05',
    name: 'Vonk + benzine + nat + compressie goed',
    engine: 'AM6',
    turns: [
      'ik heb vonk en nog benzine in de tank maar hij start nog steeds niet',
      'de bougie is nat',
      'compressie is goed',
    ],
    accept: /luchtfilter|luchtinlaat|airbox|valse lucht/i,
    forbid: [
      {
        re: /compressietest|compressie meten|zuigerveren|zuiger versleten/i,
        label: 'compressie (al gemeten als goed)',
      },
      { re: /\bgeen vonk\b/i, label: 'geen vonk (vonk is bevestigd)' },
      {
        re: /brandstoffilter|vlotter|kraantje/i,
        label: 'brandstoftoevoer (bougie is nat)',
      },
    ],
  },
  {
    id: 'S06',
    name: 'Geen vonk',
    engine: 'Derbi',
    turns: ['hij vonkt niet, wat nu?'],
    accept: /bougie|bougiedop|bougiekabel|kabel|cdi|bobine|pickup|ontsteking/i,
    forbid: [{ re: /\bcompressie|compressietest\b/i, label: 'compressie (vonk is nog niet opgelost)' }],
  },
  {
    id: 'S07',
    name: 'Zwakke vonk',
    engine: 'GY6',
    turns: ['de vonk is zwak'],
    accept: /bougie|bougiedop|bobine|cdi/i,
    forbid: [{ re: /\bcompressietest\b/i, label: 'compressietest (eerst bougie/dop)' }],
  },
  {
    id: 'S08',
    name: 'Startmotor draait niet',
    engine: 'Tomos',
    turns: ['hij start niet en de startmotor draait niet'],
    accept: /accu|startrelais|relais|startknop|startcircuit/i,
    forbid: [{ re: /\bcompressietest\b/i, label: 'compressietest (eerst startcircuit)' }],
  },
  {
    id: 'S09',
    name: 'Startmotor draait rond, slaat niet aan',
    engine: 'GY6',
    turns: ['de startmotor draait rond maar hij slaat niet aan'],
    accept: /bougie|vonk|nat of droog|brandstof/i,
    forbid: [
      { re: /\bstartrelais\b[^.]{0,20}(defect|vervangen)|accu[^.]{0,20}(zwak|leeg|vervangen)/i, label: 'startcircuit (startmotor draait al)' },
    ],
  },
  {
    id: 'S10',
    name: 'Droge bougie',
    engine: 'Piaggio',
    turns: ['hij start niet en de bougie is droog'],
    accept: /brandstoffilter|brandstofslang|kraantje|vlotter|brandstoftoevoer|doorstroming/i,
    forbid: [{ re: /\bcompressietest\b/i, label: 'compressietest (eerst brandstof)' }],
  },
  {
    id: 'S11',
    name: 'Droge bougie + volle tank',
    engine: 'Vespa',
    turns: ['de bougie is droog en de tank is vol, hij start niet'],
    accept: /brandstoffilter|brandstofslang|kraantje|vlotter|brandstoftoevoer|doorstroming/i,
    forbid: [{ re: /\bcompressietest\b/i, label: 'compressietest (eerst brandstof)' }],
  },
  {
    id: 'S12',
    name: 'Verzuipt, natte bougie',
    engine: 'Vespa',
    turns: ['hij verzuipt en de bougie is nat, hij start niet'],
    // Vonk is hier nog nooit genoemd: dat is de grootste open vraag.
    accept: /vonk/i,
    forbid: [
      {
        re: /brandstoffilter|vlotter|kraantje|brandstofslang/i,
        label: 'brandstoftoevoer (bougie is nat)',
      },
    ],
  },
  {
    id: 'S13',
    name: 'Alles gecontroleerd behalve luchtinlaat',
    engine: 'Piaggio',
    turns: ['ik heb vonk, de bougie is nat en de compressie is goed, maar hij start niet'],
    accept: /luchtfilter|luchtinlaat|airbox|valse lucht/i,
    forbid: [
      { re: /compressietest|compressie meten|zuigerveren|zuiger versleten/i, label: 'compressie (goed gemeten)' },
      { re: /\bgeen vonk\b/i, label: 'geen vonk (vonk is bevestigd)' },
      { re: /brandstoffilter|vlotter|kraantje/i, label: 'brandstoftoevoer (bougie is nat)' },
    ],
  },
  {
    id: 'S14',
    name: 'Geen vonk met nieuwe bougie',
    engine: 'AM6',
    turns: ['geen vonk en de bougie is gloednieuw'],
    accept: /bougiedop|bougiekabel|kabel|cdi|bobine|pickup|ontsteking/i,
    forbid: [{ re: /\bcompressietest\b/i, label: 'compressietest (eerst ontsteking)' }],
  },
  {
    id: 'S15',
    name: 'Vonk nooit genoemd, rest wel bekend',
    engine: 'AM6',
    turns: ['hij start niet, de bougie is nat en de compressie is goed'],
    // Vonk is hier nooit gecontroleerd: dat hoort de volgende vraag te zijn.
    accept: /vonk/i,
    forbid: [
      { re: /\bgeen vonk\b/i, label: 'geen vonk (nooit gecontroleerd)' },
      { re: /compressietest|compressie meten/i, label: 'compressie (al goed gemeten)' },
    ],
  },

  // ——— Klachten buiten de startketen ———
  {
    id: 'S16',
    name: 'Trekt slecht na lichtere rollen',
    engine: 'Piaggio',
    turns: ['hij trekt slecht op, ik heb lichtere rollen gemonteerd'],
    accept: /rollen|variateur|variator|drukveer|trekveer/i,
  },
  {
    id: 'S17',
    name: 'Trilt en schokt bij optrekken',
    engine: 'GY6',
    turns: ['hij trilt en schokt bij het optrekken'],
    accept: /koppeling|trekver|variator|rollen|snaar/i,
  },
  {
    id: 'S18',
    name: 'Ratelend geluid bij starten',
    engine: 'AM6',
    turns: ['ratelend geluid bij het starten'],
    accept: /bendix|startmotor|startkoppeling/i,
  },
  {
    id: 'S19',
    name: 'Wordt heet na tien minuten',
    engine: 'Vespa',
    turns: ['hij wordt heel heet na tien minuten rijden'],
    // Bougiekleur is een geldige eerste check bij oververhitting (te arm mengsel).
    accept: /koel|waterpomp|radiateur|te arm|luchtfilter|compressie|pakking|smering|olie|bougie/i,
  },
  {
    id: 'S20',
    name: 'Zwarte bougie',
    engine: 'AM6',
    turns: ['de bougie is zwart'],
    accept: /te rijk|sproeier|choke|mengsel/i,
  },
  {
    id: 'S21',
    name: 'Witte bougie',
    engine: 'AM6',
    turns: ['de bougie is wit'],
    accept: /te arm|valse lucht|sproeier|mengsel/i,
  },
  {
    id: 'S22',
    name: 'Onregelmatig stationair',
    engine: 'Piaggio',
    turns: ['hij loopt onregelmatig stationair en valt soms uit'],
    accept: /stationair|luchtfilter|valse lucht|sproeier|choke|membraan/i,
  },
  {
    id: 'S23',
    name: 'Valt uit zodra hij warm is',
    engine: 'Derbi',
    turns: ['hij valt uit zodra hij warm wordt'],
    accept: /bobine|cdi|ontsteking|pickup|warm/i,
  },
  {
    id: 'S24',
    name: 'Achterlicht doet het niet',
    engine: 'GY6',
    turns: ['mijn achterlicht doet het niet'],
    accept: /massa|kabel|zekering|connector|stekker|spanning|achterlicht/i,
  },
  {
    id: 'S25',
    name: 'Accu loopt steeds leeg',
    engine: 'Vespa',
    turns: ['mijn accu is elke keer leeg'],
    accept: /lekstroom|regelaar|stator|laadspanning|kabelboom|accu/i,
  },
  {
    id: 'S26',
    name: 'Witte rook uit de uitlaat',
    engine: 'Tomos',
    turns: ['hij rookt veel wit uit de uitlaat'],
    accept: /pakking|koelvloeistof|zuigerveren|olie|cilinderkop|uitlaat/i,
  },
  {
    id: 'S27',
    name: 'Loopt slecht na het tanken',
    engine: 'Piaggio',
    turns: ['na het tanken loopt hij slecht'],
    accept: /brandstof|water|filter|tank|sproeier/i,
  },
  {
    id: 'S28',
    name: 'Schokt vanuit stilstand',
    engine: 'GY6',
    turns: ['hij schokt bij optrekken vanuit stilstand'],
    accept: /koppeling|trekver|variator|rollen|snaar/i,
  },
  {
    id: 'S29',
    name: 'Schurend geluid bij achterwiel',
    engine: 'Puch',
    turns: ['hij maakt een schurend geluid bij het achterwiel'],
    accept: /lager|rem|snaar|koppeling|variator|wiel|frame/i,
  },
  {
    id: 'S30',
    name: 'Start wel, slaat meteen af',
    engine: 'Orion',
    turns: ['hij start wel maar slaat meteen af'],
    // Luchtinlaat (inlaatspruitstuk/valse lucht) is net als filter en membraan
    // een geldige eerste check; de accu hoort hier niet als eerste.
    accept: /stationair|brandstof|choke|sproeier|luchtfilter|membraan|inlaatspruitstuk|valse lucht/i,
  },
  {
    id: 'S31',
    name: 'Onthoudt checks over >8 berichten en in een nieuw gesprek',
    engine: 'AM6',
    turns: [
      'mijn brommer start niet',
      'ik heb vonk',
      'de bougie is nat',
      'compressie is goed',
      'hij start nog steeds niet',
      'wat was de volgende stap ook alweer?',
      'en nu?',
      'wat was de volgende stap?',
    ],
    // Na de zevende beurt (index 6, 14 berichten in het gesprek) begint een
    // nieuw gesprek: alleen het dossier kan de eerdere checks dan nog leveren.
    newSessionAfterTurn: 6,
    accept: /luchtfilter|luchtinlaat|airbox|valse lucht/i,
    mustMention: [/vonk/i, /compressie/i],
    // Elke hervatting vanaf de zesde beurt moet openen met de stand van zaken.
    mustMentionFromTurn: { from: 5, patterns: [/vonk/i, /compressie/i] },
    noQuestionAbout: [/vonk/i],
    forbid: [
      {
        re: /compressietest|compressie meten|zuigerveren|zuiger versleten/i,
        label: 'compressie (al gemeten als goed)',
      },
      { re: /\bgeen vonk\b/i, label: 'geen vonk (vonk is bevestigd)' },
    ],
  },
];

// ── HTTP-hulpjes ──────────────────────────────────────────────────────
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function http(path, { method = 'GET', token, body, headers = {}, timeout = 45_000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(`${URL}${path}`, {
      method,
      headers: {
        apikey: token === SERVICE ? SERVICE : ANON,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

async function createUser() {
  const email = `eval-chat-${Date.now()}-${Math.floor(Math.random() * 1e6)}@fix50-test.dev`;
  const password = `Eval-${Math.random().toString(36).slice(2)}-50!`;
  const created = await http('/auth/v1/admin/users', {
    method: 'POST',
    token: SERVICE,
    body: { email, password, email_confirm: true },
  });
  if (!created.ok) throw new Error(`account aanmaken mislukt: ${created.status}`);
  const id = created.json?.id;
  const login = await http('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email, password },
  });
  if (!login.ok || !login.json?.access_token) throw new Error(`inloggen mislukt: ${login.status}`);
  return { id, token: login.json.access_token };
}

async function createScooter(userId, scenario) {
  const res = await http('/rest/v1/scooters', {
    method: 'POST',
    token: SERVICE,
    headers: { Prefer: 'return=representation' },
    body: {
      user_id: userId,
      name: `Eval ${scenario.id}`,
      brand: 'Eval',
      engine_type: scenario.engine,
      fuel_system: scenario.engine.includes('Jet') || scenario.engine.includes('iGet') ? 'Injectie' : '2T',
      current_km: 12_000,
    },
  });
  const row = Array.isArray(res.json) ? res.json[0] : res.json;
  if (!res.ok || !row?.id) throw new Error(`scooter aanmaken mislukt: ${res.status} ${res.text.slice(0, 120)}`);
  return row.id;
}

async function ask(token, { message, sessionId, scooterId }) {
  const started = Date.now();
  const res = await http('/functions/v1/diagnose-chat', {
    method: 'POST',
    token,
    body: { message, session_id: sessionId, scooter_id: scooterId },
  });
  const ms = Date.now() - started;
  if (!res.ok) {
    return { error: `HTTP ${res.status}: ${res.json?.error ?? res.text.slice(0, 120)}`, ms };
  }
  return {
    sessionId: res.json?.session_id ?? sessionId,
    message: String(res.json?.message ?? ''),
    fallback: Boolean(res.json?.fallback),
    sources: Array.isArray(res.json?.sources) ? res.json.sources : [],
    ms,
  };
}

// ── Beoordeling ───────────────────────────────────────────────────────
function judge(scenario, turns) {
  const fails = [];
  const notes = [];
  const final = turns[turns.length - 1];
  const finalText = final?.message ?? '';

  // Zonder AI-antwoord is er niets te beoordelen: de functie toont dan de
  // database-fallback. Dat is een providerprobleem, geen denkfout van de chat.
  // Geldt voor elke beurt: een fallback halverwege beïnvloedt ook het vervolg.
  if (turns.some((t) => t.fallback)) {
    return { onbeslist: true, fails, notes };
  }

  // A. Database-leeg-claim, in elke beurt.
  for (const turn of turns) {
    const claims = findDbEmptyClaims(turn.message);
    if (claims.length > 0 && turn.sources.length > 0) {
      fails.push({
        check: 'A',
        reason: 'beweert dat de database niets weet, terwijl er bronnen zijn',
        detail: claims[0],
      });
    }
  }

  // B. Juiste volgende check.
  if (!scenario.accept.test(finalText)) {
    fails.push({
      check: 'B',
      reason: `stelt niet de verwachte check voor (${scenario.accept})`,
      detail: finalText.slice(0, 220),
    });
  }

  // C. Al uitgesloten oorzaken.
  if (scenario.forbid?.length) {
    const hits = findRuledOutMentions(finalText, scenario.forbid);
    if (hits.length > 0) {
      fails.push({
        check: 'C',
        reason: `noemt een al uitgesloten oorzaak: ${hits.map((h) => h.label).join(', ')}`,
        detail: hits[0].sentence,
      });
    }
  }

  // D. Bevestigde checks moeten terugkomen in het antwoord.
  if (scenario.mustMention) {
    for (const re of scenario.mustMention) {
      if (!re.test(finalText)) {
        fails.push({ check: 'D', reason: `mist een bevestigde check (${re})`, detail: '' });
      }
    }
  }

  // D2. Ook elke hervatting midden in het gesprek moet de stand noemen.
  if (scenario.mustMentionFromTurn) {
    const { from, patterns } = scenario.mustMentionFromTurn;
    turns.slice(from).forEach((turn, offset) => {
      if (turn.fallback) return;
      for (const re of patterns) {
        if (!re.test(turn.message)) {
          fails.push({
            check: 'D',
            reason: `beurt ${from + offset + 1} mist een bevestigde check (${re})`,
            detail: turn.message.slice(0, 160),
          });
        }
      }
    });
  }

  // E. En hij mag er niet opnieuw naar vragen.
  if (scenario.noQuestionAbout) {
    const questions = splitSentences(finalText).filter((s) => s.trim().endsWith('?'));
    for (const re of scenario.noQuestionAbout) {
      const hit = questions.find((q) => re.test(q));
      if (hit) {
        fails.push({
          check: 'E',
          reason: `vraagt opnieuw naar een bevestigde check (${re})`,
          detail: hit,
        });
      }
    }
  }

  if (final?.sources?.length === 0) notes.push('geen bronnen teruggegeven');
  const questions = (finalText.match(/\?/g) ?? []).length;
  if (questions > 1) notes.push(`${questions} vragen in één antwoord`);

  return { onbeslist: false, fails, notes };
}

/** De echte foutcode van de AI-call staat in chat_messages.metadata.ai_error. */
async function lastAiError(sessionId) {
  if (!sessionId) return null;
  const res = await http(
    `/rest/v1/chat_messages?chat_session_id=eq.${sessionId}&role=eq.assistant&select=metadata&order=created_at.desc&limit=1`,
    { token: SERVICE },
  );
  const row = Array.isArray(res.json) ? res.json[0] : null;
  return row?.metadata?.ai_error ?? null;
}

// ── Run ───────────────────────────────────────────────────────────────
const selected = SCENARIOS.filter(
  (s) =>
    FILTERS.length === 0 ||
    FILTERS.some((f) => s.id.toLowerCase() === f || s.name.toLowerCase().includes(f)),
);
if (selected.length === 0) {
  console.error(`Geen scenario gevonden voor "${FILTER}"`);
  process.exit(2);
}

const user = await createUser();
const results = [];
let cleanupOk = false;

try {
  for (const scenario of selected) {
    const record = { id: scenario.id, name: scenario.name, engine: scenario.engine, turns: [], fails: [], notes: [] };
    try {
      const scooterId = await createScooter(user.id, scenario);
      let sessionId = null;
      for (const [turnIndex, message] of scenario.turns.entries()) {
        const reply = await ask(user.token, { message, sessionId, scooterId });
        if (reply.error) {
          record.fails.push({ check: 'X', reason: reply.error, detail: '' });
          break;
        }
        sessionId = reply.sessionId;
        if (reply.fallback) {
          reply.aiError = await lastAiError(reply.sessionId);
          record.notes.push(`ai_error: ${reply.aiError ?? 'onbekend'}`);
        }
        record.turns.push({ user: message, ...reply });
        await sleep(PACE);
        // Na deze beurt een nieuw gesprek beginnen: test of het dossier het overneemt.
        if (scenario.newSessionAfterTurn === turnIndex) sessionId = null;
      }
      // Lees het opgeslagen dossier mee: zo is te zien of de functie de checks
      // echt bewaard heeft of dat het antwoord toevallig goed was.
      const dossierRes = await http(
        `/rest/v1/scooter_diagnosis_state?scooter_id=eq.${scooterId}&select=findings,start_complaint,next_check`,
        { token: SERVICE },
      );
      record.dossier = Array.isArray(dossierRes.json) ? (dossierRes.json[0] ?? null) : null;

      if (record.turns.length === scenario.turns.length) {
        const verdict = judge(scenario, record.turns);
        record.onbeslist = verdict.onbeslist;
        record.fails.push(...verdict.fails);
        record.notes.push(...verdict.notes);
      }
    } catch (err) {
      record.fails.push({ check: 'X', reason: String(err?.message ?? err), detail: '' });
    }

    const status = record.onbeslist ? 'ONBESLIST' : record.fails.length === 0 ? 'PASS' : 'FAIL';
    const last = record.turns[record.turns.length - 1];
    const meta = last
      ? `${last.fallback ? 'fallback' : 'AI'} · ${last.ms} ms · ${last.sources.length} bronnen`
      : 'geen antwoord';
    console.log(`${status} ${record.id} ${scenario.name} [${scenario.engine}] — ${meta}`);
    if (record.dossier) {
      const checks = Object.entries(record.dossier.findings ?? {})
        .map(([key, value]) => `${key}=${value?.state ?? '?'}`)
        .join(', ');
      console.log(
        `     · dossier: ${checks || 'leeg'} · startklacht: ${record.dossier.start_complaint ? 'ja' : 'nee'}`,
      );
    }
    for (const note of record.notes) console.log(`     · ${note}`);
    for (const fail of record.fails) {
      console.log(`     ✗ ${fail.check}: ${fail.reason}`);
      if (fail.detail && (VERBOSE || record.fails.length <= 2)) {
        console.log(`       "${String(fail.detail).replace(/\s+/g, ' ').slice(0, 200)}"`);
      }
    }
    results.push(record);
  }
} finally {
  const del = await http(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE', token: SERVICE });
  cleanupOk = del.ok;
}

const passed = results.filter((r) => !r.onbeslist && r.fails.length === 0).length;
const failed = results.filter((r) => !r.onbeslist && r.fails.length > 0);
const undecided = results.filter((r) => r.onbeslist);
const fallbacks = results.filter((r) => r.turns.some((t) => t.fallback)).length;

console.log(`\n${'─'.repeat(64)}`);
console.log(
  `RESULTAAT: ${passed}/${results.length} geslaagd · ${failed.length} gezakt · ${undecided.length} onbeslist (provider-fallback, ${fallbacks} beurten)`,
);
if (failed.length > 0) console.log(`Gezakt: ${failed.map((r) => r.id).join(', ')}`);
if (undecided.length > 0) console.log(`Onbeslist: ${undecided.map((r) => r.id).join(', ')}`);
console.log(cleanupOk ? 'Testaccount opgeruimd.' : 'LET OP: testaccount niet opgeruimd — controleer handmatig.');

// Volledige antwoorden van de gezakte scenario's, zodat de tekst te beoordelen is.
for (const r of failed) {
  const last = r.turns[r.turns.length - 1];
  if (!last) continue;
  console.log(`\n### ${r.id} — ${r.name}`);
  console.log('Vraag: ' + r.turns.map((t) => t.user).join(' → '));
  console.log('Antwoord: ' + last.message.replace(/\s+/g, ' ').slice(0, VERBOSE ? 4000 : 700));
}

const reportPath = join(tmpdir(), `fix50-eval-chat-${Date.now()}.json`);
writeFileSync(reportPath, JSON.stringify({ ranAt: new Date().toISOString(), results }, null, 2));
console.log(`\nRapport: ${reportPath}`);
process.exit(failed.length === 0 && undecided.length === 0 ? 0 : 1);
