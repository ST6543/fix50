/**
 * Webhook-service: stuurt een key-event van de app naar de Edge Function
 * `webhook-dispatch`, die het via Svix (Standard Webhooks) aflevert bij de
 * eindpunten van de klant. De API-sleutel blijft server-side.
 *
 * De aanroep hoort ná een geslaagde schrijfactie; een mislukte aanroep mag
 * die schrijfactie nooit ongedaan maken (Svix doet de retries).
 */
import { AppError } from './api';
import { supabase } from '@/lib/supabase';

/** De key-events die de app als webhook naar buiten stuurt. */
export type WebhookEventType = 'maintenance.created' | 'fuel.created' | 'tuning.created';

export interface WebhookDelivery {
  /** Svix message-id; daarmee volg je de aflevering in Svix. */
  messageId: string;
  eventType: WebhookEventType;
  eventId: string;
}

interface WebhookDispatchResponse {
  ok?: boolean;
  messageId?: string;
  eventType?: string;
  eventId?: string;
}

/**
 * Meldt één lokaal opgeslagen record aan de webhook-aflevering.
 * `recordId` is het id van de rij in Supabase; daar leidt de server een
 * stabiele event-id uit af (dedupe, ook na een offline-retry).
 */
export async function sendWebhookEvent(args: {
  eventType: WebhookEventType;
  recordId: string;
  payload: Record<string, unknown>;
}): Promise<WebhookDelivery> {
  const { data, error } = await supabase.functions.invoke('webhook-dispatch', {
    body: args,
  });
  if (error) throw new AppError('Webhook versturen mislukt.');

  const res = (data ?? {}) as WebhookDispatchResponse;
  if (!res.ok || typeof res.messageId !== 'string' || typeof res.eventId !== 'string') {
    throw new AppError('Webhook versturen mislukt.');
  }
  return {
    messageId: res.messageId,
    eventType: args.eventType,
    eventId: res.eventId,
  };
}