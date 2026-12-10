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
 * Dubbel (zelfde titel) telt één keer en de vers berekende versie wint.
 */
export function mergeInsightLines(
  stored: InsightInput[],
  live: InsightInput[],
  max = 5,
): string[] {
  const seen = new Set<string>();
  const picked: InsightInput[] = [];
  for (const signal of [...live, ...stored]) {
    const key = signal.title.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    picked.push(signal);
    if (picked.length >= max) break;
  }
  return picked.map((s) => `- [${s.kind} · ${s.severity}] ${s.title}: ${s.detail}`);
}
