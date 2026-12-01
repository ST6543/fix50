/**
 * Daglimiet per gebruiker voor de AI-endpoints met een vision-call
 * (scan-invoice, scan-odometer, plug-photo) — dezelfde klep als in
 * diagnose-chat: één ingelogde gebruiker mag per dag maar een beperkt aantal
 * AI-calls doen, zodat niemand onbeperkt AI-credits kan verbranden.
 *
 * De telling staat in public.ai_usage_daily (alleen service-role) en wordt
 * verhoogd vóór de AI-call: een mislukte call telt dus mee. Zo kan een client
 * niet blijven herhalen tot er toevallig een gelukt antwoord uit komt.
 */

/** Standaardlimiet per gebruiker per dag per functie. */
export const DEFAULT_SCAN_DAILY_LIMIT = 20;

/**
 * Leest de limiet uit de omgeving. Onbruikbare waarden (leeg, 0, negatief,
 * NaN) vallen terug op de standaard, zodat een typefout in een secret de
 * limiet niet stilletjes op "onbeperkt" zet.
 */
export function parseDailyLimit(raw: string | undefined, fallback = DEFAULT_SCAN_DAILY_LIMIT): number {
  const parsed = Number((raw ?? '').trim());
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.floor(parsed);
}

/** Zelfde toon als diagnose-chat/ai-insights: één zin, geen techniek. */
export function dailyLimitMessage(label: string): string {
  return `Dagelijkse limiet voor ${label} bereikt. Probeer het morgen weer.`;
}

type QuotaAdmin = {
  rpc: (
    fn: string,
    params: Record<string, string | number>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};

/**
 * Telt één AI-call voor deze gebruiker en geeft terug of hij nog mag.
 * De database telt atomisch (zie consume_ai_daily_quota), dus parallelle
 * verzoeken kunnen de limiet niet passeren.
 *
 * Bij een storing in de teller laten we de call door — zelfde keuze als
 * diagnose-chat, dat een mislukte telling negeert: een kapotte teller mag de
 * functie niet platleggen.
 */
export async function consumeDailyQuota(
  admin: QuotaAdmin,
  args: { userId: string; feature: string; limit: number },
): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc('consume_ai_daily_quota', {
      p_user_id: args.userId,
      p_feature: args.feature,
      p_limit: args.limit,
    });
    if (error) {
      console.error(`daglimiet: tellen mislukt (${args.feature})`);
      return true;
    }
    return data === true;
  } catch {
    console.error(`daglimiet: tellen mislukt (${args.feature})`);
    return true;
  }
}
