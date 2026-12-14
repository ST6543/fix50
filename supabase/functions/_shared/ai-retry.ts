/**
 * Welke AI-fouten de moeite van een tweede poging waard zijn.
 *
 * Alleen tijdelijke fouten: te veel verzoeken (429), een storing bij de provider
 * (5xx), een timeout, een netwerkfout of een leeg antwoord. Een verkeerde key
 * (401) of een ongeldig verzoek (400) wordt nooit herhaald: dat kost alleen tijd.
 *
 * Puur TypeScript, dus met jest te testen.
 */

/** Korte wachttijd vóór de herkansing. */
export const RETRY_DELAY_MS = 1200;

export function isRetryableAiError(error: string | undefined | null): boolean {
  if (!error) return false;
  if (error === 'timeout' || error === 'netwerk' || error === 'leeg_antwoord') return true;
  const status = /^provider_status_(\d{3})$/.exec(error);
  if (!status) return false;
  const code = Number(status[1]);
  return code === 429 || code >= 500;
}
