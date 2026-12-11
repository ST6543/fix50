/**
 * Signalen voor de diagnose-chat: dezelfde trendberekeningen als ai-insights.
 *
 * De chat krijgt twee bronnen:
 *   1. de laatste opgeslagen ai_insights-regels van deze gebruiker/scooter
 *      (wat de app al liet zien);
 *   2. vers berekende signalen uit de tankbeurten en metingen, zodat een vraag
 *      over verbruik of tijden altijd echte getallen krijgt.
 *
 * Verse signalen gaan voor: die hebben de nieuwste cijfers.
 */

export interface InsightInput {
  kind: string;
  severity: string;
  title: string;
  detail: string;
}

/**
 * Voegt opgeslagen en verse signalen samen tot promptregels.
 * - 'info'-signalen zijn ruis en vallen weg.
 * - Een vers berekend signaal vervangt een ouder opgeslagen signaal van dezelfde
 *   soort, ook als de titel anders is.
 * - Daarna telt een dubbele titel één keer; de verse versie wint.
 */
export function mergeInsightLines(
  stored: InsightInput[],
  live: InsightInput[],
  max = 5,
): string[] {
  const isNoise = (s: InsightInput) => s.severity === 'info';
  const liveSignals = live.filter((s) => !isNoise(s));
  // Een verse trend van een bepaalde soort maakt een oud opgeslagen signaal
  // van dezelfde soort overbodig, ongeacht de titel.
  const liveKinds = new Set(liveSignals.map((s) => s.kind));
  const storedSignals = stored.filter(
    (s) => !isNoise(s) && !liveKinds.has(s.kind),
  );

  const seen = new Set<string>();
  const picked: InsightInput[] = [];
  for (const signal of [...liveSignals, ...storedSignals]) {
    const key = signal.title.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    picked.push(signal);
    if (picked.length >= max) break;
  }
  return picked.map((s) => `- [${s.kind} · ${s.severity}] ${s.title}: ${s.detail}`);
}
