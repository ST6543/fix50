/**
 * Uitgaande webhooks via Svix (Standard Webhooks) voor FIX50.
 *
 * Eén Svix-application per gebruiker (uid = user_id); daar hangen de
 * eindpunten van de klant onder. Svix ondertekent elk bericht volgens de
 * Standard Webhooks-spec, regelt de retries en bewaart de afleverpogingen
 * (delivery logs) — wij sturen alleen het event.
 *
 * Deze module blijft vrij van Deno-API's, zodat jest hem direct kan testen.
 */
import { Svix } from 'npm:svix@2.11.1';
import { z } from 'npm:zod@3.25.76';

/**
 * De key-events die de app naar buiten stuurt. Payload per event:
 * - maintenance.created: scooter_id, record_id, item_name, km_at_service, cost_cents, done_at
 * - fuel.created:        scooter_id, fuel_log_id, odometer_km, liters, total_cents, filled_at
 * - tuning.created:      scooter_id, tuning_change_id, part, old_value, new_value, result, changed_at
 */
export const WEBHOOK_EVENTS = ['maintenance.created', 'fuel.created', 'tuning.created'] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];
export type WebhookPayload = Record<string, unknown>;

/** Vaste prefix per event; een Svix-eventId mag geen '.' bevatten. */
const EVENT_ID_PREFIX: Record<WebhookEventType, string> = {
  'maintenance.created': 'mt',
  'fuel.created': 'fuel',
  'tuning.created': 'tune',
};

/**
 * Body van webhook-dispatch: één key-event van de ingelogde gebruiker.
 * De client stuurt het record-id; de stabiele Svix-eventId leiden we hier af.
 */
export const webhookRequestSchema = z.object({
  eventType: z.enum(WEBHOOK_EVENTS),
  recordId: z.string().trim().min(1).max(120),
  payload: z.record(z.unknown()),
});
export type WebhookRequest = z.infer<typeof webhookRequestSchema>;

export interface WebhookMessage {
  /** Svix-application: de user_id van de klant. */
  appId: string;
  eventType: WebhookEventType;
  /** Stabiele id per record; tevens idempotency-key richting Svix. */
  eventId: string;
  payload: WebhookPayload;
}

export interface WebhookDelivery {
  /** Svix message-id; daarmee volg je status en pogingen in Svix. */
  messageId: string;
  eventType: WebhookEventType;
  eventId: string;
}

export function isWebhookEventType(value: unknown): value is WebhookEventType {
  return typeof value === 'string' && (WEBHOOK_EVENTS as readonly string[]).includes(value);
}

/**
 * Stabiele event-id voor Svix: event-type + record-id. Een dubbele aanroep
 * (offline-queue, retry) levert daardoor geen tweede webhook op.
 */
export function buildEventId(eventType: WebhookEventType, recordId: string): string {
  const id = recordId.trim();
  if (!id) throw new Error('recordId ontbreekt voor dit webhook-event.');
  if (id.includes('.')) throw new Error("recordId mag geen '.' bevatten (Svix eventId).");
  return `${EVENT_ID_PREFIX[eventType]}_${id}`;
}

/** Svix-client met de server-side API-sleutel; nooit in de app-bundel. */
export function createSvixClient(apiKey: string | null | undefined): Svix {
  const token = (apiKey ?? '').trim();
  if (!token) throw new Error('SVIX_API_KEY ontbreekt; uitgaande webhooks staan uit.');
  return new Svix(token);
}

/**
 * Verstuurt één event via Svix. De payload krijgt de event-envelope mee
 * (`type` + `id`), zoals de Standard Webhooks-voorbeelden voorschrijven.
 * Svix doet de ondertekening, retries en delivery logs.
 */
export async function sendWebhook(
  client: Svix,
  message: WebhookMessage,
): Promise<WebhookDelivery> {
  const appId = message.appId.trim();
  const eventId = message.eventId.trim();
  if (!appId) throw new Error('appId ontbreekt voor dit webhook-event.');
  if (!eventId) throw new Error('eventId ontbreekt voor dit webhook-event.');

  const created = await client.message.create(
    appId,
    {
      // Maakt de application bij de eerste webhook aan (bestaande blijft staan).
      application: { name: 'FIX50', uid: appId },
      eventType: message.eventType,
      eventId,
      payload: { ...message.payload, type: message.eventType, id: eventId },
    },
    { idempotencyKey: eventId },
  );

  return { messageId: created.id, eventType: message.eventType, eventId };
}