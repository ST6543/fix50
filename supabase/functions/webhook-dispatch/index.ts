/**
 * webhook-dispatch — stuurt één key-event van de ingelogde gebruiker als
 * Svix-webhook naar de eindpunten van die klant (Standard Webhooks).
 *
 * De app roept dit aan ná een geslaagde schrijfactie (onderhoud, tankbeurt,
 * tuningwijziging). Svix regelt de ondertekening, de retries en de delivery
 * logs; de API-sleutel blijft server-side (SVIX_API_KEY).
 */
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { errorJson, json, preflight } from '../_shared/cors.ts';
import {
  buildEventId,
  createSvixClient,
  sendWebhook,
  webhookRequestSchema,
} from '../_shared/webhooks.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return errorJson('Alleen POST toegestaan', 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return errorJson('Niet ingelogd', 401, 'unauthenticated');

  const apiKey = Deno.env.get('SVIX_API_KEY');
  if (!apiKey || !apiKey.trim()) {
    return errorJson('Webhooks zijn niet geconfigureerd', 503, 'not_configured');
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  );
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return errorJson('Ongeldige sessie', 401, 'unauthenticated');

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return errorJson('Ongeldige JSON', 400, 'bad_json');
  }
  const parsed = webhookRequestSchema.safeParse(payload);
  if (!parsed.success) return errorJson('Ongeldig event', 400, 'bad_request');

  try {
    // Eén Svix-application per gebruiker (uid = user_id).
    const delivery = await sendWebhook(createSvixClient(apiKey), {
      appId: userData.user.id,
      eventType: parsed.data.eventType,
      eventId: buildEventId(parsed.data.eventType, parsed.data.recordId),
      payload: parsed.data.payload,
    });
    return json({
      ok: true,
      messageId: delivery.messageId,
      eventType: delivery.eventType,
      eventId: delivery.eventId,
    });
  } catch (err) {
    console.error('Svix-webhook mislukt', err);
    return errorJson('Webhook versturen mislukt', 502, 'svix_error');
  }
});