/**
 * AI-adapter voor Edge Functions. De API-key komt uitsluitend uit Deno.env
 * (supabase secrets set AI_API_KEY=...) en verlaat de server nooit.
 * OpenAI-compatibel zodat provider later wisselbaar is via AI_API_BASE/AI_MODEL.
 *
 * Tijdelijke fouten (429, 5xx, timeout, netwerk, leeg antwoord) krijgen één
 * korte herkansing. Lukt die ook niet, dan valt de chat terug op een antwoord
 * zonder AI (zie fallback.ts). Een verkeerde key wordt nooit herhaald.
 */
import { isRetryableAiError, RETRY_DELAY_MS } from './ai-retry.ts';

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiResult {
  ok: boolean;
  content: string | null;
  error?: string;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function callAi(
  turns: ChatTurn[],
  opts: { maxTokens?: number; timeoutMs?: number; retry?: number } = {},
): Promise<AiResult> {
  const apiKey = Deno.env.get('AI_API_KEY');
  if (!apiKey) {
    return { ok: false, content: null, error: 'AI_API_KEY ontbreekt (server secret)' };
  }
  const base = Deno.env.get('AI_API_BASE') ?? 'https://api.openai.com/v1';
  const model = Deno.env.get('AI_MODEL') ?? 'gpt-4o-mini';

  const attempts = 1 + Math.max(0, opts.retry ?? 0);
  let result = await callOnce(apiKey, base, model, turns, opts);
  for (let attempt = 1; attempt < attempts; attempt++) {
    if (result.ok || !isRetryableAiError(result.error)) break;
    // Kort wachten: bij een 429 helpt een seconde vaak al, en de gebruiker
    // wacht mee. Langer wachten is erger dan een keer terugvallen.
    console.error(`AI herkansing ${attempt} na ${result.error}`);
    await sleep(RETRY_DELAY_MS);
    result = await callOnce(apiKey, base, model, turns, opts);
  }
  return result;
}

async function callOnce(
  apiKey: string,
  base: string,
  model: string,
  turns: ChatTurn[],
  opts: { maxTokens?: number; timeoutMs?: number },
): Promise<AiResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 25_000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: turns,
        temperature: 0.3,
        // 1200 i.p.v. 700: reasoning-modellen (bijv. gpt-oss-120b) verbruiken redeneertokens binnen max_tokens.
        max_tokens: opts.maxTokens ?? 1200,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      // Log zonder secrets of gebruikersdata.
      console.error(`AI provider error: status=${res.status}`);
      return { ok: false, content: null, error: `provider_status_${res.status}` };
    }
    const data = await res.json();
    const content: string | undefined = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.length === 0) {
      return { ok: false, content: null, error: 'leeg_antwoord' };
    }
    return { ok: true, content };
  } catch (err) {
    const msg = err instanceof Error ? err.name : 'onbekend';
    console.error(`AI call mislukt: ${msg}`);
    return { ok: false, content: null, error: msg === 'AbortError' ? 'timeout' : 'netwerk' };
  } finally {
    clearTimeout(timer);
  }
}
