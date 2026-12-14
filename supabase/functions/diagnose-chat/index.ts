/**
 * diagnose-chat — beveiligde Edge Function.
 * Flow: auth → rate limit → scooter-eigenaarscheck → database search →
 * AI (redeneerlaag) → output-validatie (Zod) → chat opslaan → antwoord.
 * Fallback zonder AI: toon direct de beste database-hits.
 */
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { errorJson, json, preflight } from '../_shared/cors.ts';
import { aiResponseSchema, chatRequestSchema, type AiResponse } from '../_shared/schemas.ts';
import { callAi } from '../_shared/ai.ts';
import { calcSentence, checkAnswer, correctionPrompt, isCalcQuestion } from '../_shared/answer-checks.ts';
import { buildFallbackAnswer, pickCalculatorLines } from '../_shared/fallback.ts';
import { buildSystemPrompt, buildUserTurn } from '../_shared/prompt.ts';
import { buildBlockContext } from '../_shared/blocks.ts';
import { buildCalculatorBlock } from '../_shared/toolbox.ts';
import { jetTuningProposal } from '../_shared/tuning-proposal.ts';
import { mergeInsightLines } from '../_shared/insights.ts';
import {
  detectFuelTrendServer,
  detectPerformanceDropServer,
  detectRunTrendServer,
  type RunPoint,
  type SignalRow,
} from '../_shared/signals.ts';
import {
  carriedOverFindings,
  extractFindings,
  filterRuledOut,
  findingsFromStored,
  findingsToStored,
  hasStartComplaint,
  isDiagnosisFollowUp,
  mergeFindings,
  enforceNextCheck,
  nextCheckHint,
  nextCheckKind,
  nextCheckOptions,
} from '../_shared/findings.ts';
import {
  dropOffTopic,
  formatDiagnosisForPrompt,
  getMaintenanceContext,
  getTuningContext,
  getRecentMessages,
  getScooterContext,
  getStoredInsightSignals,
  getScooterDossier,
  saveScooterDossier,
  searchWithFallback,
  type SearchedDiagnosis,
} from '../_shared/context.ts';

const DAILY_USER_LIMIT = Number(Deno.env.get('AI_DAILY_USER_LIMIT') ?? '60');

async function checkRateLimit(admin: ReturnType<typeof createClient>, userId: string): Promise<boolean> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const { count, error } = await admin
    .from('chat_messages')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'user')
    .gte('created_at', startOfDay.toISOString());
  // eenvoudige globale limiet per dag is te grof; hier: per-user limiet via eigen berichten
  void count;
  void error;
  // Per-user telling via chat_sessions join is duur; gebruik een ruwe RPC-loze benadering:
  // tel user-berichten in sessies van deze gebruiker.
  const { data: sessions } = await admin
    .from('chat_sessions')
    .select('id')
    .eq('user_id', userId);
  const ids = (sessions ?? []).map((s: { id: string }) => s.id);
  if (ids.length === 0) return true;
  const { count: userMsgs } = await admin
    .from('chat_messages')
    .select('id', { count: 'exact', head: true })
    .in('chat_session_id', ids)
    .eq('role', 'user')
    .gte('created_at', startOfDay.toISOString());
  return (userMsgs ?? 0) < DAILY_USER_LIMIT;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return errorJson('Alleen POST toegestaan', 405);

  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return errorJson('Niet ingelogd', 401, 'unauthenticated');

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // 1) Authenticatie — verify the JWT with the auth server.
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return errorJson('Ongeldige sessie', 401, 'unauthenticated');
  const userId = userData.user.id;

  // 2) Input-validatie
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return errorJson('Ongeldige JSON', 400, 'bad_json');
  }
  const parsed = chatRequestSchema.safeParse(payload);
  if (!parsed.success) return errorJson('Ongeldig verzoek', 400, 'bad_request');
  const { message, session_id, scooter_id } = parsed.data;

  // 3) Rate limit (AI-kostenbeheersing)
  if (!(await checkRateLimit(admin, userId))) {
    return errorJson('Dagelijks berichtenlimiet bereikt. Probeer het morgen weer.', 429, 'rate_limited');
  }

  // 4) Scooter-eigenaarscheck + context
  let scooter = null;
  if (scooter_id) {
    scooter = await getScooterContext(admin as never, userId, scooter_id);
    if (!scooter) return errorJson('Scooter niet gevonden', 403, 'forbidden');
  }

  // Het dossier van deze scooter gaat boven de gespreksgeschiedenis: een check
  // die twee gesprekken geleden bevestigd is, blijft geldig.
  const dossier = scooter ? await getScooterDossier(admin as never, userId, scooter.id) : null;

  // 5) Sessie beheren (title afgeleid van eerste bericht)
  let sessionId = session_id ?? null;
  if (sessionId) {
    const { data: sess } = await admin
      .from('chat_sessions')
      .select('id')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!sess) sessionId = null;
  }
  if (!sessionId) {
    const title = message.length > 48 ? `${message.slice(0, 45)}…` : message;
    const { data: newSession, error: sessErr } = await admin
      .from('chat_sessions')
      .insert({ user_id: userId, scooter_id: scooter_id ?? null, title })
      .select('id')
      .single();
    if (sessErr || !newSession) return errorJson('Kon gesprek niet opslaan', 500, 'db_error');
    sessionId = (newSession as { id: string }).id;
  }

  // 6) Gespreksgeschiedenis eerst: die bepaalt de zoekvragen én de checks.
  const history = await getRecentMessages(admin as never, sessionId, 8);
  const previousUserTexts = history.filter((m) => m.role === 'user').map((m) => m.content);

  // Database eerst: relevante FIX50-records ophalen (met de eerdere klacht als context).
  const engineType = scooter?.engine_type ?? null;
  const searchRows = await searchWithFallback(
    admin as never,
    message,
    engineType,
    12,
    previousUserTexts,
  );
  // Vangnet: dezelfde klachtfilter als in de zoekfunctie. Zo kan een zijspoor
  // (koppelingshuis bij oververhitting, accu bij "slaat meteen af") nooit de
  // eerste check worden, ook niet als de zoekfunctie het record als eerste zet.
  const diagnosisRows = dropOffTopic(searchRows, message);
  const maintenance = scooter
    ? await getMaintenanceContext(admin as never, scooter.id)
    : { recent: [], openReminders: [] };
  const tuningContext = scooter ? await getTuningContext(admin as never, scooter.id) : [];

  // Rekenaars: echte getallen uit de setup, de tankbeurten en de laatste meting.
  const fuelLogs = scooter
    ? ((
        await admin
          .from('fuel_logs')
          .select('liters, odometer_km, filled_at')
          .eq('scooter_id', scooter.id)
          .order('filled_at', { ascending: false })
          .limit(20)
      ).data ?? [])
    : [];
  const latestRun = scooter
    ? ((
        await admin
          .from('performance_runs')
          .select('max_speed_kmh, t0_50_s, gps_quality, started_at')
          .eq('scooter_id', scooter.id)
          .not('max_speed_kmh', 'is', null)
          .order('started_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      ).data ?? null)
    : null;
  const calculators = scooter
    ? buildCalculatorBlock({
        scooter,
        setup: scooter.setup,
        fuelLogs: fuelLogs as { liters: number; odometer_km: number; filled_at: string }[],
        latestRun: latestRun as {
          max_speed_kmh: number | null;
          t0_50_s: number | null;
          gps_quality: string;
          started_at: string;
        } | null,
      })
    : { block: '', lines: [], jetProposal: null };

  // Signalen, net als bij ai-insights: verbruikstrend, meetafwijking en
  // onderhoud. Eerst de vers berekende trend uit de eigen ritten, daarna de
  // laatste opgeslagen inzichten van deze gebruiker/scooter.
  const trendRuns = scooter
    ? ((
        await admin
          .from('performance_runs')
          .select('setup_id, t0_50_s, started_at')
          .eq('scooter_id', scooter.id)
          .not('t0_50_s', 'is', null)
          .order('started_at', { ascending: true })
          .limit(20)
      ).data ?? [])
    : [];
  const liveSignals = [
    detectFuelTrendServer(fuelLogs as { odometer_km: number; liters: number; filled_at: string }[]),
    detectRunTrendServer(trendRuns as unknown as RunPoint[]),
    detectPerformanceDropServer(trendRuns as unknown as RunPoint[]),
  ].filter((s): s is SignalRow => s !== null);
  const storedSignals = scooter ? await getStoredInsightSignals(admin as never, userId, scooter.id) : [];
  const insightLines = mergeInsightLines(storedSignals, liveSignals);

  // Gebruikersbericht opslaan vóór de AI-call (ook bij timeout zit het gesprek vast in de geschiedenis).
  await admin.from('chat_messages').insert({ chat_session_id: sessionId, role: 'user', message });

  // Checks die de gebruiker in dit gesprek al noemde (laatste stand telt) +
  // de FIX50-oorzaken die daardoor afvallen. Zo hoeft de AI niet te zeggen dat
  // de database niets weet van "vonk is er, benzine zit erin, hij start niet".
  const userTexts = [...previousUserTexts];
  if (userTexts[userTexts.length - 1]?.trim() !== message.trim()) userTexts.push(message);
  const conversationFindings = extractFindings(userTexts);
  const persistedFindings = findingsFromStored(dossier?.findings ?? {});
  // Dossier + dit gesprek: wat de gebruiker nu zegt wint van wat er eerder is
  // vastgesteld, maar een check uit een ouder gesprek verdwijnt niet meer.
  const findings = mergeFindings(persistedFindings, conversationFindings);
  const carriedOver = carriedOverFindings(persistedFindings, conversationFindings);
  const startComplaint = hasStartComplaint(userTexts) || Boolean(dossier?.startComplaint);
  // Een oud dossier mag alleen meepraten als het nog over die diagnose gaat;
  // anders vervuilt een startklacht een vraag over bijvoorbeeld rolletjes.
  const diagnosisActive =
    startComplaint || conversationFindings.length > 0 || isDiagnosisFollowUp([message]);
  const promptFindings = diagnosisActive ? findings : conversationFindings;
  const { kept, removed } = filterRuledOut(diagnosisRows, promptFindings);
  // Als elke rij afvalt (bijv. alleen vonk-records gevonden), houd de zoektreffers
  // als vangnet: een lege lijst maakt de AI pas echt blind.
  const relevantRows = kept.length > 0 ? kept : diagnosisRows;
  const nextCheck =
    diagnosisActive && startComplaint ? nextCheckHint(findings, { startComplaint: true }) : null;
  // Tikbare antwoorden voor de voorgeschreven check; leeg als er geen check is.
  const options =
    diagnosisActive && startComplaint ? nextCheckOptions(findings, { startComplaint: true }) : [];
  // Hervat de gebruiker een lopende diagnose ("en nu?", "wat was de volgende
  // stap?"), dan moet het antwoord openen met de stand van zaken. De promptregel
  // alleen bleek te vrijblijvend; deze herinnering staat in de laatste beurt.
  const resuming = isDiagnosisFollowUp([message]) && findings.length > 0;
  const openingReminder =
    carriedOver.length > 0 || resuming
      ? 'VERPLICHT: begin je antwoord met één zin die samenvat wat al bevestigd is (noem de bevestigde checks bij naam) en welke check nog openstaat. Ga daarna pas in op de vraag.'
      : null;

  // Dossier bijwerken vóór de AI-call: de checks zijn al feiten, ook als het
  // antwoord straks mislukt of de provider weigert.
  if (scooter) {
    const nowIso = new Date().toISOString();
    await saveScooterDossier(admin as never, userId, scooter.id, {
      findings: findingsToStored(findings, dossier?.findings ?? {}, nowIso),
      startComplaint,
      nextCheck: nextCheck ?? dossier?.nextCheck ?? null,
      updatedAt: nowIso,
    });
  }

  const diagnosisBlock = formatDiagnosisForPrompt(relevantRows);

  // Vraagt de gebruiker naar de setup of een berekening, dan moet het antwoord
  // de getallen uit REKENTOOLS noemen in plaats van terug te vragen wat er al staat.
  const calcQuestion = isCalcQuestion(message);
  // Alleen de rekenregels die bij de vraag passen: een regel waar niet naar
  // gevraagd is, leest als ruis en is terecht niet te controleren.
  const answerCalcLines = calcQuestion ? pickCalculatorLines(calculators.lines, message) : [];
  const calcReminder =
    calcQuestion && calculators.lines.length > 0
      ? 'De vraag gaat over de setup of een berekening. Gebruik de getallen uit REKENTOOLS letterlijk in je antwoord en stel geen vraag over invoer die daar al staat.'
      : null;

  // 7) AI redeneerlaag
  let assistantMessage: string | null = null;
  let action: AiResponse['action'] = null;
  let usedFallback = false;

  const turns = [
    {
      role: 'system' as const,
      content: buildSystemPrompt({
        scooter,
        diagnosisRows: relevantRows,
        maintenance,
        tuningContext,
        blockContext: buildBlockContext(scooter),
        findings: promptFindings,
        ruledOut: removed,
        nextCheck,
        carriedKeys: diagnosisActive ? carriedOver.map((f) => f.key) : [],
        calculatorBlock: calculators.block || null,
        insightContext: insightLines,
      }),
    },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user' as const, content: buildUserTurn(message, diagnosisBlock, openingReminder, calcReminder) },
  ];

  // Eén korte herkansing bij een tijdelijke fout (429, 5xx, timeout).
  const ai = await callAi(turns, { retry: 1 });
  if (ai.ok && ai.content) {
    const parsed = parseAiAnswer(ai.content);
    if (parsed) {
      assistantMessage = parsed.message;
      action = parsed.action;
    }
  }

  // 7b) De voorgeschreven check is leidend. Kiest het model toch een eigen
  // record (bijv. ontstekingstiming waar de luchtinlaat hoort), dan zet deze
  // stap de check uit de FIX50-volgorde als sluitzin neer.
  const checkKind = nextCheckKind(findings, { startComplaint: true });
  if (assistantMessage && nextCheck) {
    assistantMessage = enforceNextCheck(assistantMessage, checkKind);
  }

  // 7b2) Geeft de chat een sproeiradvies, dan komt er meteen een
  // ADD_TUNING_CHANGE met de oude en de nieuwe waarde bij. De gebruiker
  // bevestigt hem met één tik; de server schrijft zelf niets.
  if (assistantMessage && !action) {
    action = jetTuningProposal({
      answer: assistantMessage,
      message,
      proposal: calculators.jetProposal,
    });
  }

  // 7c) Zelfde controles als de eval: geen claim dat de database leeg is, geen
  // oorzaak die al afvalt en geen vraag naar een bevestigde check. Bij een fout
  // mag het model het antwoord één keer opnieuw schrijven; het betere antwoord
  // blijft staan.
  if (assistantMessage) {
    const answerArgs = {
      sourceCount: relevantRows.length,
      findings: promptFindings,
      ruledOut: removed,
      calcLines: answerCalcLines,
    };
    const firstProblems = checkAnswer({ message: assistantMessage, ...answerArgs });
    if (firstProblems.length > 0) {
      console.error('AI-antwoord afgekeurd:', firstProblems.map((p) => p.code).join(','));
      const retry = await callAi([
        ...turns,
        { role: 'system' as const, content: correctionPrompt(firstProblems) },
      ]);
      const retryParsed = retry.ok && retry.content ? parseAiAnswer(retry.content) : null;
      if (retryParsed) {
        const retryMessage = nextCheck
          ? enforceNextCheck(retryParsed.message, checkKind)
          : retryParsed.message;
        const retryProblems = checkAnswer({ message: retryMessage, ...answerArgs });
        if (retryProblems.length <= firstProblems.length) {
          assistantMessage = retryMessage;
          action = retryParsed.action;
        }
        if (retryProblems.length > 0) {
          console.error('Tweede AI-antwoord ook afgekeurd:', retryProblems.map((p) => p.code).join(','));
        }
      }
    }
  }

  // 7d) Blijft het model de berekende getallen weglaten, dan zet de server ze
  // er zelf bij. Zo staat er nooit een eigen getal waar een berekend getal
  // hoort, en blijft de sluitcheck de laatste regel.
  if (assistantMessage && answerCalcLines.length > 0) {
    const stillMissing = checkAnswer({
      message: assistantMessage,
      sourceCount: relevantRows.length,
      findings: promptFindings,
      ruledOut: removed,
      calcLines: answerCalcLines,
    }).some((p) => p.code === 'calc_missing');
    if (stillMissing) {
      console.error('AI-antwoord zonder berekende getallen, getallen toegevoegd');
      assistantMessage = `${calcSentence(answerCalcLines)}\n\n${assistantMessage}`;
    }
  }

  // 8) Fallback: antwoord zonder AI. De gebruiker houdt de checks die hij zelf
  // noemde, de berekende getallen en de voorgeschreven volgende check.
  if (!assistantMessage) {
    usedFallback = true;
    console.error('AI-terugval gebruikt:', ai.error ?? 'schema');
    assistantMessage = buildFallbackAnswer({
      message,
      rows: relevantRows,
      findings: promptFindings,
      calcLines: calculators.lines,
      nextCheck: nextCheck ? checkKind : 'none',
    });
  }

  // 9) Assistant-bericht met metadata opslaan
  await admin.from('chat_messages').insert({
    chat_session_id: sessionId,
    role: 'assistant',
    message: assistantMessage,
    metadata: {
      diagnosis_ids: relevantRows.slice(0, 8).map((r) => r.id),
      action_proposed: action ?? null,
      options,
      calculations: calculators.lines,
      fallback: usedFallback,
      // Alleen de foutcode van de AI-call (geen key, geen gebruikersdata).
      ai_error: usedFallback ? (ai.error ?? 'schema') : null,
    },
  });
  await admin
    .from('chat_sessions')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', sessionId);

  return json({
    session_id: sessionId,
    message: assistantMessage,
    action: action,
    fallback: usedFallback,
    options,
    calculations: calculators.lines,
    sources: relevantRows.slice(0, 5).map((r: SearchedDiagnosis) => ({
      id: r.id,
      category: r.category,
      problem: r.problem,
      score: r.score,
    })),
  });
});

/** Leest het JSON-antwoord van het model; null als het onbruikbaar is. */
function parseAiAnswer(content: string): { message: string; action: AiResponse['action'] } | null {
  try {
    const jsonText = content.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
    const raw = JSON.parse(jsonText) as unknown;
    const validated = aiResponseSchema.safeParse(raw);
    if (validated.success) {
      return { message: validated.data.message, action: validated.data.action ?? null };
    }
    // Een ongeldige actie mag het hele antwoord niet weggooien: de tekst is
    // nog steeds bruikbaar, alleen de actie vervalt (er wordt niets uitgevoerd).
    const text = (raw as { message?: unknown } | null)?.message;
    const fallbackParse =
      typeof text === 'string' && text.trim().length > 0
        ? aiResponseSchema.safeParse({ message: text, action: null })
        : null;
    if (fallbackParse?.success) {
      console.error(
        'AI-actie ongeldig, antwoord zonder actie gebruikt:',
        validated.error.issues[0]?.message,
      );
      return { message: fallbackParse.data.message, action: null };
    }
    console.error('AI-output faalde schema-validatie:', validated.error.issues[0]?.message);
    return null;
  } catch {
    console.error('AI-output was geen geldige JSON');
    return null;
  }
}

