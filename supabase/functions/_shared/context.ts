/**
 * Context-retrieval voor de diagnose-chat.
 * Database eerst: alleen relevante FIX50-records gaan naar het AI-model.
 */
import type { DiagnosisContext } from './schemas.ts';
import type { StoredFindings } from './findings.ts';

export interface SearchedDiagnosis {
  id: string;
  category: string;
  engine_type: string;
  problem: string;
  symptoms: string;
  causes: string;
  visual_test: string | null;
  measurement_test: string | null;
  road_test: string | null;
  solution: string | null;
  severity: string;
  score: number;
}

export interface ScooterContext {
  id: string;
  name: string;
  brand: string | null;
  model: string | null;
  year: number | null;
  engine_type: string | null;
  fuel_system: string | null;
  current_km: number;
  /** Gemiddeld km per week; null = niet ingesteld (geen km-schatting). */
  avg_km_per_week: number | null;
  /** Moment van de laatste kilometerstand-update; ankerpunt voor de schatting. */
  updated_at: string;
  setup: Record<string, unknown> | null;
}

export async function searchDiagnosis(
  serviceClient: { rpc: Function },
  query: string,
  engineType: string | null,
  limit = 8,
): Promise<SearchedDiagnosis[]> {
  const { data, error } = await serviceClient.rpc('search_diagnosis', {
    p_query: query,
    p_engine_type: engineType,
    p_limit: limit,
  });
  if (error) {
    console.error('search_diagnosis RPC fout:', error.message);
    return [];
  }
  return (data ?? []) as SearchedDiagnosis[];
}

/**
 * Woorden die in een Nederlandse klacht niets zeggen over de techniek.
 * "start" staat er bewust NIET in: dat is juist het kernwoord bij een startklacht.
 */
const STOPWORDS = new Set([
  'maar', 'nog', 'steeds', 'niet', 'geen', 'mijn', 'hij', 'zij', 'het', 'een', 'dat', 'dit', 'deze',
  'wel', 'ook', 'als', 'dan', 'heb', 'hebt', 'heeft', 'hebben', 'zijn', 'was', 'waren', 'wordt', 'worden',
  'voor', 'met', 'van', 'tot', 'toch', 'even', 'heel', 'veel', 'weer', 'gisteren', 'vandaag', 'altijd',
  'soms', 'nogal', 'maakt', 'maken', 'doet', 'doen', 'gaat', 'gaan', 'zit', 'zitten', 'loopt', 'lopen',
  'naar', 'over', 'onder', 'boven', 'waarom', 'hoezo', 'welke', 'want', 'dus', 'alleen', 'gewoon',
  'probleem', 'ding', 'dingen', 'weer', 'weinig', 'meer', 'erg', 'ergens', 'iets', 'niets', 'precies',
]);

/** Systeemnamen uit de klacht → de FIX50-categorie die daar bij hoort. */
const SYSTEM_QUERIES: { pattern: RegExp; query: string }[] = [
  { pattern: /\b(vonk|vonkt|vonken|ontsteking|bougie|bougiedop|cdi|pickup)\b/, query: 'Ontsteking' },
  {
    pattern: /\b(benzine|brandstof|tank|carburateur|sproeier|vlotter|choke|membraan)\b/,
    query: 'Brandstof',
  },
  { pattern: /\b(compressie|zuiger|zuigerveren|cilinder|cilinderkop)\b/, query: 'Motor Intern' },
  {
    pattern: /\b(startmotor|startknop|startrelais|relais|accu|contactslot|remschakelaar)\b/,
    query: 'Startsysteem',
  },
  { pattern: /\b(luchtfilter|inlaat|spruitstuk|luchtbox)\b/, query: 'Luchtinlaat' },
  { pattern: /\b(variator|rollen|snaar|koppeling|drukveer|vario)\b/, query: 'CVT' },
];

const COMPLAINT_QUERIES: { pattern: RegExp; query: string }[] = [
  {
    pattern: /\bstart(t|en)?\b[^.!?]{0,25}\b(niet|moeilijk|slecht)\b|\bslaat\s+niet\s+aan\b/,
    query: 'start niet',
  },
  { pattern: /\bloopt\s+(slecht|onregelmatig)\b/, query: 'loopt slecht' },
  { pattern: /\btrekt\s+(slecht|niet|traag)\b/, query: 'trekt slecht' },
  { pattern: /\b(heet|oververhit|warmloper)\b/, query: 'wordt heet' },
  { pattern: /\b(rata?elt?|tikt|giert|bromt|geluid|herrie)\b/, query: 'maakt geluid' },
  { pattern: /\b(accu|elektrisch|verlichting|kortsluiting|zekering)\b/, query: 'elektrisch probleem' },
  // "slaat meteen af" is een stationair-/brandstofklacht; zonder deze vraag
  // vindt de zoekfunctie vooral accu-records die over "afvallen" praten.
  { pattern: /\bslaat\s+(meteen|direct|gelijk|snel)?\s*af\b/, query: 'stationair' },
];

/**
 * Systemen die bij een klacht vaak als eerste check opduiken, terwijl ze een
 * zijspoor zijn. Voorbeeld: bij oververhitting komt "koppelingshuis blauw"
 * bovendrijven, en bij "slaat meteen af" de accu. De filter dropt die records
 * alleen als de gebruiker het systeem zelf niet noemt.
 */
const OFF_TOPIC_FILTERS: { complaint: RegExp; system: RegExp; rescue: string[] }[] = [
  {
    complaint: /\b(heet|oververhit|warmloper|warm\s+wordt|temperatuur|koelvloeistof)\b/i,
    system: /\b(koppeling|koppelingshuis|variator|variateur|rollen|snaar|drukveer|trekveer|cvt)\b/i,
    rescue: ['koeling', 'wordt heet'],
  },
  {
    complaint:
      /\b(slaat|valt)\s+(meteen|direct|gelijk|snel)\s+af\b|\bvalt\s+uit\s+(zodra|meteen|direct)\b|\bslaat\s+af\b/i,
    system: /\b(accu|startmotor|startrelais|startknop|laadspanning|lekstroom|stator|regelaar|kabelboom|startcircuit)\b/i,
    rescue: ['stationair', 'valse lucht'],
  },
];

/**
 * Zoekvragen voor als de klachtfilter alle treffers weghaalt. Dan bevat de
 * eerste zoekronde alleen zijspoor-records (bijv. alleen accu-records voor
 * "slaat meteen af"), en zonder deze tweede ronde blijven die staan.
 */
export function offTopicRescueQueries(text: string): string[] {
  const t = (text ?? '').toLowerCase();
  const out: string[] = [];
  for (const filter of OFF_TOPIC_FILTERS) {
    if (!filter.complaint.test(t)) continue;
    if (filter.system.test(t)) continue;
    out.push(...filter.rescue);
  }
  return [...new Set(out)];
}

/**
 * Haalt records weg die bij deze klacht een bekend zijspoor zijn. Blijft er
 * niets over, dan blijven de originele treffers staan: een lege lijst maakt de
 * AI pas echt blind.
 */
export function dropOffTopic(rows: SearchedDiagnosis[], text: string): SearchedDiagnosis[] {
  const t = (text ?? '').toLowerCase();
  let out = rows;
  for (const filter of OFF_TOPIC_FILTERS) {
    if (!filter.complaint.test(t)) continue;
    // Noemt de gebruiker het systeem zelf, dan is het geen zijspoor.
    if (filter.system.test(t)) continue;
    const kept = out.filter((r) => !filter.system.test(`${r.problem} ${r.category}`.toLowerCase()));
    if (kept.length > 0) out = kept;
  }
  return out;
}

/**
 * Zoekvragen voor één klacht: de volledige zin, de herkende klacht, de
 * genoemde systemen en de langste inhoudswoorden. Zo mist de zoekfunctie geen
 * relevante records als de zin te lang is voor full-text search.
 */
export function buildSearchQueries(message: string, previousUserMessages: string[] = []): string[] {
  const lower = message.toLowerCase();
  const out: string[] = [message.trim()];

  // Klacht en systemen ook uit de laatste beurten halen: een vervolgvraag als
  // "de bougie is nat" alleen levert te weinig context voor de zoekfunctie,
  // waardoor de startklacht uit beeld raakt.
  const contextText = [message, ...previousUserMessages.slice(-2)].join(' ').toLowerCase();

  for (const c of COMPLAINT_QUERIES) {
    if (c.pattern.test(contextText)) out.push(c.query);
  }
  for (const s of SYSTEM_QUERIES) {
    if (s.pattern.test(contextText)) out.push(s.query);
  }

  const words = lower
    .split(/[^a-zà-ÿ0-9]+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w))
    .sort((a, b) => b.length - a.length)
    .slice(0, 2);
  out.push(...words);

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const q of out.map((x) => x.trim())) {
    const key = q.toLowerCase();
    if (!q || seen.has(key)) continue;
    seen.add(key);
    unique.push(q);
  }
  return unique.slice(0, 6);
}

/**
 * Hetzelfde probleem staat in de database per bloktype ("Geen vonk" 6×).
 * Zonder dedupe vullen die duplicaten alle prompt-slots en ziet de AI de rest
 * van de kennisbank niet meer. Het eerste voorkomen wint; binnen één zoekvraag
 * sorteert de RPC al op score, en zo blijft de volgorde over meerdere
 * zoekvragen heen gespreid (elke vraag draagt zijn eigen treffers bij).
 */
export function dedupeByProblem(rows: SearchedDiagnosis[]): SearchedDiagnosis[] {
  const seen = new Set<string>();
  const out: SearchedDiagnosis[] = [];
  for (const row of rows) {
    const key = row.problem.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

/**
 * Database-eerst zoeken met meerdere vraagvarianten, ontdubbeld op probleem.
 * Geeft tot 12 verschillende FIX50-problemen terug, zodat de AI oorzaken kan
 * uitsluiten in plaats van zes keer dezelfde rij te zien.
 */
export async function searchWithFallback(
  serviceClient: { rpc: Function },
  message: string,
  engineType: string | null,
  limit = 12,
  previousUserMessages: string[] = [],
): Promise<SearchedDiagnosis[]> {
  const queries = buildSearchQueries(message, previousUserMessages);
  const all: SearchedDiagnosis[] = [];

  // Per zoekvraag een paar treffers, zodat één systeem (bijv. alle "start"-
  // records) niet de hele lijst vult en de rest van de kennisbank onzichtbaar wordt.
  for (const query of queries) {
    const hits = await searchDiagnosis(serviceClient, query, engineType, 4);
    all.push(...hits);
    if (all.length >= limit * 3) break;
  }

  // Laatst genoemde klacht telt: een vervolgvraag ("en nu?") houdt de
  // oorspronkelijke klacht in beeld via de eerdere gebruikersberichten.
  const contextText = [message, ...previousUserMessages.slice(-2)].join(' ');
  let rows = dropOffTopic(dedupeByProblem(all), contextText);

  // Haalt de filter alles weg (of blijft alleen het zijspoor over), zoek dan
  // breder: dezelfde klacht zonder motorfilter. De filter draait daarna opnieuw,
  // zodat de zijspoor-records alsnog verdwijnen.
  const rescueQueries = offTopicRescueQueries(contextText);
  if (rescueQueries.length > 0) {
    const rescue: SearchedDiagnosis[] = [];
    for (const query of rescueQueries) {
      rescue.push(...(await searchDiagnosis(serviceClient, query, null, 4)));
    }
    if (rescue.length > 0) rows = dropOffTopic(dedupeByProblem([...rows, ...rescue]), contextText);
  }
  return rows.slice(0, limit);
}

export async function getScooterContext(
  serviceClient: { from: Function },
  userId: string,
  scooterId: string,
): Promise<ScooterContext | null> {
  const { data } = await serviceClient
    .from('scooters')
    .select(
      'id, user_id, name, brand, model, year, engine_type, fuel_system, current_km, avg_km_per_week, updated_at, scooter_setups(*)',
    )
    .eq('id', scooterId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!data) return null;
  const { scooter_setups, ...scooter } = data as Record<string, unknown> & { scooter_setups: unknown };
  return {
    ...(scooter as unknown as ScooterContext),
    setup: firstSetupRow(scooter_setups),
  };
}

/**
 * PostgREST geeft een 1-op-1-relatie (unieke scooter_id) als object terug,
 * maar een losse join kan ook een array geven. Beide vormen komen voor; zonder
 * deze helper bleef de setup in de chat altijd leeg.
 */
export function firstSetupRow(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    const first = value[0];
    return first && typeof first === 'object' ? (first as Record<string, unknown>) : null;
  }
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/** Onderhoudscontext: laatste 5 records + open reminders (voor onderhoudsvragen in chat). */
export async function getMaintenanceContext(
  serviceClient: { from: Function },
  scooterId: string,
): Promise<{ recent: string[]; openReminders: string[] }> {
  const { data: records } = await serviceClient
    .from('maintenance_records')
    .select('done_at, km_at_service, custom_name, maintenance_items(name)')
    .eq('scooter_id', scooterId)
    .order('done_at', { ascending: false })
    .limit(5);

  const { data: reminders } = await serviceClient
    .from('maintenance_reminders')
    .select('title, severity, due_km')
    .eq('scooter_id', scooterId)
    .eq('status', 'open')
    .limit(6);

  return {
    recent: (records ?? []).map((r: Record<string, unknown>) => {
      const item = r.maintenance_items as { name?: string } | null;
      const name = item?.name ?? r.custom_name ?? 'onderhoud';
      const km = r.km_at_service ? ` op ${r.km_at_service} km` : '';
      return `${name}${km}`;
    }),
    openReminders: (reminders ?? []).map(
      (r: Record<string, unknown>) => `${r.title}${r.due_km ? ` (rond ${r.due_km} km)` : ''}`,
    ),
  };
}

/**
 * Laatste opgeslagen ai_insights-signalen voor deze gebruiker en scooter.
 * Scooter-loze signalen (scooter_id null) tellen mee: die gaan over de rijder.
 * Alleen recente rijen (standaard 14 dagen) tellen mee: een oude verbruikstrend
 * mag niet als actueel advies in de chat belanden.
 * Een databasefout mag de chat nooit blokkeren, dus dan gewoon een lege lijst.
 */
export const STORED_INSIGHT_MAX_AGE_DAYS = 14;

export async function getStoredInsightSignals(
  serviceClient: { from: Function },
  userId: string,
  scooterId: string | null,
  maxAgeDays: number = STORED_INSIGHT_MAX_AGE_DAYS,
): Promise<{ kind: string; severity: string; title: string; detail: string }[]> {
  const since = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000).toISOString();
  let query = serviceClient
    .from('ai_insights')
    .select('kind, severity, title, detail, scooter_id, created_at')
    .eq('user_id', userId);
  // Filter op de database als die dat ondersteunt; plaatsing vóór en na de
  // scooter-filter maakt de functie bruikbaar met verschillende mock-clients.
  if (typeof query?.gte === 'function') {
    const filtered = query.gte('created_at', since);
    if (filtered) query = filtered;
  }
  if (scooterId && typeof query?.or === 'function') {
    const scoped = query.or(`scooter_id.eq.${scooterId},scooter_id.is.null`);
    if (scoped) query = scoped;
  }
  if (typeof query?.gte === 'function') {
    const filtered = query.gte('created_at', since);
    if (filtered) query = filtered;
  }
  const { data, error } = await query.order('created_at', { ascending: false }).limit(10);
  if (error || !Array.isArray(data)) return [];
  const cutoff = Date.parse(since);
  return (data as { kind: string; severity: string; title: string; detail: string; created_at?: string | null }[])
    .filter((r) => {
      if (r.severity === 'info') return false;
      if (!r.created_at) return true;
      const t = Date.parse(r.created_at);
      return Number.isNaN(t) || t >= cutoff;
    })
    .map((r) => ({
      kind: r.kind,
      severity: r.severity,
      title: r.title,
      detail: r.detail,
    }));
}

export async function getTuningContext(serviceClient: { from: Function }, scooterId: string): Promise<string[]> {
  const { data, error } = await serviceClient
    .from('tuning_changes')
    .select('created_at, part, old_value, new_value, result')
    .eq('scooter_id', scooterId)
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) return [];
  return formatTuningContext((data ?? []) as TuningRecord[]);
}

export interface TuningRecord {
  created_at?: string | null;
  part?: string | null;
  old_value?: string | null;
  new_value?: string | null;
  result?: string | null;
}

/** Pure formatter: "part old_value → new_value, gevolg" — testbaar in jest. */
export function formatTuningContext(recs: TuningRecord[]): string[] {
  return recs.map((r) => {
    const datum = r.created_at ? `${r.created_at.slice(0, 10)}` : '';
    const verandering = r.old_value
      ? `${r.part ?? 'tuning'}: ${r.old_value} → ${r.new_value ?? '?'}`
      : `${r.part ?? 'tuning'}: ${r.new_value || 'toegepast'}`;
    const gevolg = r.result ? `, gevolg: ${r.result}` : '';
    return `${datum} ${verandering}${gevolg}`.trim();
  });
}

export function formatDiagnosisForPrompt(rows: SearchedDiagnosis[]): string {
  if (rows.length === 0) return '(geen relevante FIX50-diagnoserecords gevonden)';
  return rows
    .map((r, i) => {
      const parts = [
        // Het id staat erbij zodat de AI een OPEN_DIAGNOSIS-actie alleen met een
        // bestaand record kan voorstellen (en niet een id verzint).
        `#${i + 1} [id: ${r.id}] [relevantie ${Number(r.score).toFixed(1)}]`,
        `Categorie: ${r.category} | Bloktype: ${r.engine_type}`,
        `Probleem: ${r.problem}`,
        r.symptoms ? `Symptomen: ${r.symptoms}` : null,
        r.causes ? `Oorzaken: ${r.causes}` : null,
        r.visual_test ? `Visuele test: ${r.visual_test}` : null,
        r.measurement_test ? `Meettest: ${r.measurement_test}` : null,
        r.road_test ? `Rijtest: ${r.road_test}` : null,
        r.solution ? `Oplossing: ${r.solution}` : null,
      ].filter(Boolean);
      return parts.join('\n');
    })
    .join('\n---\n');
}

/** Maximaal de laatste N berichten als gesprekscontext (kostenbeheersing). */
export async function getRecentMessages(
  serviceClient: { from: Function },
  sessionId: string,
  limit = 8,
): Promise<{ role: 'user' | 'assistant'; content: string }[]> {
  const { data } = await serviceClient
    .from('chat_messages')
    .select('role, message')
    .eq('chat_session_id', sessionId)
    .in('role', ['user', 'assistant'])
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data ?? [])
    .reverse()
    .map((m: { role: 'user' | 'assistant'; message: string }) => ({
      role: m.role,
      content: m.message,
    }));
}

/** Het diagnose-dossier van één scooter (checks over gesprekken heen). */
export interface ScooterDossier {
  findings: StoredFindings;
  /** Speelde er ooit een startklacht op deze scooter? Bepaalt de checkvolgorde. */
  startComplaint: boolean;
  /** De check die nog openstaat, als tekst klaar voor de prompt. */
  nextCheck: string | null;
  updatedAt: string | null;
}

/**
 * Leest het dossier. Ontbreekt het (of is de tabel nog niet gemigreerd), dan
 * geeft de chat gewoon door met alleen het huidige gesprek.
 */
export async function getScooterDossier(
  serviceClient: { from: Function },
  userId: string,
  scooterId: string,
): Promise<ScooterDossier | null> {
  const { data, error } = await serviceClient
    .from('scooter_diagnosis_state')
    .select('findings, start_complaint, next_check, updated_at')
    .eq('scooter_id', scooterId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    console.error('dossier lezen mislukt:', error.message);
    return null;
  }
  if (!data) return null;
  const row = data as {
    findings?: unknown;
    start_complaint?: boolean;
    next_check?: string | null;
    updated_at?: string | null;
  };
  return {
    findings: (row.findings ?? {}) as StoredFindings,
    startComplaint: Boolean(row.start_complaint),
    nextCheck: row.next_check ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

/** Schrijft het dossier bij; een fout mag het antwoord nooit blokkeren. */
export async function saveScooterDossier(
  serviceClient: { from: Function },
  userId: string,
  scooterId: string,
  dossier: ScooterDossier,
): Promise<void> {
  const { error } = await serviceClient.from('scooter_diagnosis_state').upsert(
    {
      scooter_id: scooterId,
      user_id: userId,
      findings: dossier.findings,
      start_complaint: dossier.startComplaint,
      next_check: dossier.nextCheck,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'scooter_id' },
  );
  if (error) console.error('dossier opslaan mislukt:', error.message);
}
