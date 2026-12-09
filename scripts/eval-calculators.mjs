/**
 * eval-calculators.mjs — test de rekenaars in de live diagnose-chat.
 *
 * Maakt een wegwerpaccount met één scooter met een echte setup, drie
 * tankbeurten en een GPS-meting. Stelt daarna vier vragen en controleert of
 * het antwoord de berekende getallen noemt:
 *   1. verbruik (1 op 25,0 / 4,0 L/100km)
 *   2. sproeiradvies (84–91 bij 70 cc en 17,5 mm, gemonteerd 92)
 *   3. vertanding (11/52 = 4,73; 10/52 geeft +10,0% koppel en −9,1% snelheid)
 *   4. km per week en geschatte kilometerstand
 *
 * Gebruik:
 *   node --env-file=.env scripts/eval-calculators.mjs
 *   node --env-file=.env scripts/eval-calculators.mjs --verbose
 *
 * Exitcode 0 = alle vragen noemen de getallen, 1 = minstens één vraag niet.
 * Er worden geen secrets geprint; het account wordt daarna opgeruimd.
 */
const URL = (process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
const ANON = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const VERBOSE = process.argv.includes('--verbose');
const PACE = Number(process.argv.find((a) => a.startsWith('--pace='))?.split('=')[1] ?? 9000);

if (!URL || !ANON || !SERVICE) {
  console.error('SUPABASE_URL / publishable key / service role ontbreken in .env');
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function http(path, { method = 'GET', token, body, headers = {}, timeout = 60_000 } = {}) {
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
  const email = `eval-calc-${Date.now()}-${Math.floor(Math.random() * 1e6)}@fix50-test.dev`;
  const password = `Eval-${Math.random().toString(36).slice(2)}-50!`;
  const created = await http('/auth/v1/admin/users', {
    method: 'POST',
    token: SERVICE,
    body: { email, password, email_confirm: true },
  });
  if (!created.ok) throw new Error(`account aanmaken mislukt: ${created.status}`);
  const login = await http('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email, password },
  });
  if (!login.ok || !login.json?.access_token) throw new Error(`inloggen mislukt: ${login.status}`);
  return { id: created.json?.id, token: login.json.access_token };
}

async function insert(path, rows) {
  const res = await http(`/rest/v1/${path}`, {
    method: 'POST',
    token: SERVICE,
    headers: { Prefer: 'return=representation' },
    body: rows,
  });
  if (!res.ok) throw new Error(`${path} invoegen mislukt: ${res.status} ${res.text.slice(0, 160)}`);
  return Array.isArray(res.json) ? res.json[0] : res.json;
}

async function ask(token, { message, sessionId, scooterId }) {
  const started = Date.now();
  const res = await http('/functions/v1/diagnose-chat', {
    method: 'POST',
    token,
    body: { message, session_id: sessionId, scooter_id: scooterId },
  });
  const ms = Date.now() - started;
  if (!res.ok) return { error: `HTTP ${res.status}: ${res.json?.error ?? res.text.slice(0, 120)}`, ms };
  return {
    sessionId: res.json?.session_id ?? sessionId,
    message: String(res.json?.message ?? ''),
    fallback: Boolean(res.json?.fallback),
    calculations: Array.isArray(res.json?.calculations) ? res.json.calculations : [],
    ms,
  };
}

const QUESTIONS = [
  {
    id: 'C01',
    message: 'Wat is mijn gemiddelde verbruik?',
    expect: [/1\s?op\s?25/, /4,0\s?L/],
  },
  {
    id: 'C02',
    message: 'Past mijn hoofdsproeier van 92 bij mijn setup?',
    expect: [/92/, /84/, /91/],
  },
  {
    id: 'C03',
    message: 'Wat gebeurt er met mijn top als ik een tandje kleiner voor monteer?',
    expect: [/5,20/, /10\s?%/, /9\s?%/, /71/],
  },
  {
    id: 'C04',
    message: 'Hoeveel km rijd ik per week en wat is mijn geschatte kilometerstand?',
    expect: [/60/, /1[\s.]?200/],
  },
];

const user = await createUser();
const results = [];
let cleanupOk = false;

try {
  const scooter = await insert('scooters', {
    user_id: user.id,
    name: 'Eval rekenaars',
    brand: 'Eval',
    engine_type: 'AM6',
    fuel_system: '2T',
    current_km: 1200,
    avg_km_per_week: 60,
  });
  const scooterId = scooter.id;

  await insert('scooter_setups', {
    scooter_id: scooterId,
    bloktype: 'AM6',
    cilinder: '70cc sport',
    cilinderinhoud_cc: 70,
    carburateur: '17,5 mm',
    carburateurmaat_mm: 17.5,
    hoofdsproeier: 92,
    stationairsproeier: 38,
    naaldpositie: '3',
    uitlaat: 'sport',
    vertanding: '11/52',
  });

  await insert('fuel_logs', [
    { user_id: user.id, scooter_id: scooterId, odometer_km: 1000, liters: 4, filled_at: '2026-11-10T10:00:00.000Z' },
    { user_id: user.id, scooter_id: scooterId, odometer_km: 1100, liters: 4, filled_at: '2026-11-20T10:00:00.000Z' },
    { user_id: user.id, scooter_id: scooterId, odometer_km: 1200, liters: 4, filled_at: '2026-11-30T10:00:00.000Z' },
  ]);

  await insert('performance_runs', {
    user_id: user.id,
    scooter_id: scooterId,
    started_at: '2026-11-25T10:00:00.000Z',
    ended_at: '2026-11-25T10:05:00.000Z',
    duration_s: 300,
    distance_m: 4200,
    max_speed_kmh: 78,
    avg_speed_kmh: 45,
    t0_50_s: 8.2,
    gps_quality: 'goed',
    points: [],
  });

  let sessionId = null;
  for (const question of QUESTIONS) {
    const reply = await ask(user.token, { message: question.message, sessionId, scooterId });
    if (reply.error) {
      results.push({ ...question, error: reply.error, missing: question.expect });
      console.log(`FAIL ${question.id} — ${reply.error}`);
      continue;
    }
    sessionId = reply.sessionId;
    const missing = question.expect.filter((re) => !re.test(reply.message));
    const pass = missing.length === 0 && !reply.fallback;
    results.push({ ...question, ...reply, missing });
    console.log(
      `${pass ? 'PASS' : 'FAIL'} ${question.id} — ${reply.fallback ? 'fallback' : 'AI'} · ${reply.ms} ms · ${reply.calculations.length} rekenregels`,
    );
    if (missing.length > 0) console.log(`     ✗ mist: ${missing.map(String).join(', ')}`);
    if (VERBOSE) console.log(`     rekenregels: ${reply.calculations.join(' | ')}`);
    if (VERBOSE || !pass) console.log(`     "${reply.message.replace(/\s+/g, ' ').slice(0, 600)}"`);
    await sleep(PACE);
  }
} finally {
  const del = await http(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE', token: SERVICE });
  cleanupOk = del.ok;
}

const passed = results.filter((r) => !r.error && r.missing.length === 0).length;
console.log(`\n${'─'.repeat(64)}`);
console.log(`RESULTAAT: ${passed}/${results.length} vragen noemen de berekende getallen`);
console.log(cleanupOk ? 'Testaccount opgeruimd.' : 'LET OP: testaccount niet opgeruimd — controleer handmatig.');
process.exit(passed === results.length ? 0 : 1);
