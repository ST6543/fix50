/**
 * Foutmonitoring: wat `logAppError` vastlegt, gaat ook naar de server.
 *
 * De app vangt op veel plekken fouten stil af — offline-wachtrij, PDF-export,
 * AI-verwoording — zodat de gebruiker nooit een leeg scherm ziet. Daardoor
 * bleef een echte fout ook voor ons onzichtbaar. Deze module hangt een
 * rapporteur aan de bestaande error-log die de melding in `error_reports`
 * schrijft.
 *
 * Regels:
 *   * nooit gooien, nooit de app laten hangen (monitoring is bijzaak);
 *   * maximaal een paar keer dezelfde melding en een vast maximum per sessie,
 *     zodat een foutlus de tabel niet volloopt;
 *   * zonder sessie alleen lokaal loggen — er is dan geen user_id om aan te
 *     hangen, en anon heeft geen rechten.
 */
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { logAppError, setErrorReporter, type LoggedAppError } from '@/lib/error-log';

/** Meerdere keren dezelfde melding is zeldzaam interessant; dit is genoeg. */
const MAX_IDENTICAL = 3;
/** Plafond per app-sessie: een foutlus mag de tabel niet vullen. */
const MAX_PER_SESSION = 50;
/** Velden in de tabel zijn tekst; houd een bizarre fout de insert niet laten falen. */
const MAX_MESSAGE = 2000;
const MAX_STACK = 8000;
const MAX_CONTEXT = 500;

const identical = new Map<string, number>();
let sent = 0;

/** Alleen voor tests: tellers terugzetten. */
export function resetErrorReporting(): void {
  identical.clear();
  sent = 0;
}

function fingerprint(entry: LoggedAppError): string {
  return `${entry.screen}|${entry.context ?? ''}|${entry.message}`;
}

/** Stuurt één melding naar de server. Faalt stil: monitoring mag niets breken. */
export async function sendErrorReport(entry: LoggedAppError): Promise<void> {
  try {
    const key = fingerprint(entry);
    const count = (identical.get(key) ?? 0) + 1;
    identical.set(key, count);
    if (count > MAX_IDENTICAL) return;
    if (sent >= MAX_PER_SESSION) return;
    sent += 1;

    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return;

    const { error } = await supabase.from('error_reports').insert({
      user_id: userId,
      screen: entry.screen.slice(0, 120),
      message: entry.message.slice(0, MAX_MESSAGE),
      context: entry.context ? entry.context.slice(0, MAX_CONTEXT) : null,
      stack: entry.stack ? entry.stack.slice(0, MAX_STACK) : null,
      platform: Platform.OS,
    });
    if (error) {
      // Geen rechten of geen netwerk: de lokale log heeft de melding al.
      console.warn('[FIX50] Foutrapport niet verzonden:', error.message);
    }
  } catch (err) {
    console.warn(
      '[FIX50] Foutrapport mislukt:',
      err instanceof Error ? err.message : String(err),
    );
  }
}

/**
 * Hangt de rapporteur aan de error-log. Idempotent: meerdere aanroepen zijn
 * onschadelijk.
 */
export function initErrorReporting(): void {
  setErrorReporter((entry) => {
    void sendErrorReport(entry);
  });
}

interface ErrorUtilsLike {
  getGlobalHandler?: () => ((error: Error, isFatal?: boolean) => void) | undefined;
  setGlobalHandler: (fn: (error: Error, isFatal?: boolean) => void) => void;
}

let globalHandlerInstalled = false;

/**
 * Vangt fouten die buiten React om ontstaan (een async taak die niemand
 * afvangt) en zet ze in dezelfde log. De bestaande handler blijft draaien,
 * zodat het gedrag van de app niet verandert.
 */
export function installGlobalErrorHandler(): void {
  if (globalHandlerInstalled) return;
  const utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (!utils?.setGlobalHandler) return;
  globalHandlerInstalled = true;

  const previous = utils.getGlobalHandler?.();
  utils.setGlobalHandler((error, isFatal) => {
    logAppError(error, 'App', isFatal ? 'fatale fout' : 'onafgevangen fout');
    previous?.(error, isFatal);
  });
}
