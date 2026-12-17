/**
 * Tests voor de Svix-webhookkoppeling: eventlijst, stabiele event-id's,
 * de payload-envelope en de message.create-aanroep. De SDK wordt gemockt,
 * dus er is geen netwerk, account of API-sleutel nodig.
 */
const mockMessageCreate = jest.fn();
const mockSvixConstructor = jest.fn();

jest.mock('npm:svix@2.11.1', () => {
  class MockSvix {
    message: { create: (...args: unknown[]) => unknown };
    constructor(token: string) {
      mockSvixConstructor(token);
      this.message = { create: (...args: unknown[]) => mockMessageCreate(...args) };
    }
  }
  return { Svix: MockSvix };
});

import {
  buildEventId,
  createSvixClient,
  isWebhookEventType,
  sendWebhook,
  WEBHOOK_EVENTS,
  webhookRequestSchema,
} from '../supabase/functions/_shared/webhooks';

const fuelMessage = {
  appId: 'user-1',
  eventType: 'fuel.created' as const,
  eventId: 'fuel_0b4c8f2e',
  payload: { scooter_id: 'scooter-1', odometer_km: 12340, liters: 6.5 },
};

beforeEach(() => {
  mockMessageCreate.mockReset();
  mockSvixConstructor.mockReset();
});

describe('webhook-events', () => {
  test('alleen de key-events van de app zijn toegestaan', () => {
    expect(WEBHOOK_EVENTS).toEqual(['maintenance.created', 'fuel.created', 'tuning.created']);
    expect(isWebhookEventType('tuning.created')).toBe(true);
    expect(isWebhookEventType('scooter.deleted')).toBe(false);
    expect(isWebhookEventType(undefined)).toBe(false);
  });

  test('buildEventId is stabiel, getrimd en bevat geen punt', () => {
    expect(buildEventId('tuning.created', '0b4c8f2e')).toBe('tune_0b4c8f2e');
    expect(buildEventId('maintenance.created', ' abc ')).toBe('mt_abc');
    expect(buildEventId('fuel.created', '0b4c8f2e')).not.toContain('.');
  });

  test('buildEventId weigert een lege of puntige record-id', () => {
    expect(() => buildEventId('fuel.created', '   ')).toThrow(/recordId/);
    expect(() => buildEventId('fuel.created', '1.2')).toThrow(/recordId mag geen/);
  });
});

describe('createSvixClient', () => {
  test('zonder SVIX_API_KEY geen client', () => {
    expect(() => createSvixClient(undefined)).toThrow(/SVIX_API_KEY/);
    expect(() => createSvixClient('   ')).toThrow(/SVIX_API_KEY/);
  });

  test('geeft de sleutel aan de Svix-SDK', () => {
    createSvixClient(' sk_test_123 ');
    expect(mockSvixConstructor).toHaveBeenCalledWith('sk_test_123');
  });
});

describe('sendWebhook', () => {
  test('stuurt een Standard Webhooks-bericht met envelope, application en idempotency-key', async () => {
    mockMessageCreate.mockResolvedValue({ id: 'msg_123' });

    const delivery = await sendWebhook(createSvixClient('sk_test_123'), fuelMessage);

    expect(mockMessageCreate).toHaveBeenCalledTimes(1);
    const [appId, message, options] = mockMessageCreate.mock.calls[0]!;
    expect(appId).toBe('user-1');
    expect(message).toEqual({
      application: { name: 'FIX50', uid: 'user-1' },
      eventType: 'fuel.created',
      eventId: 'fuel_0b4c8f2e',
      payload: {
        scooter_id: 'scooter-1',
        odometer_km: 12340,
        liters: 6.5,
        type: 'fuel.created',
        id: 'fuel_0b4c8f2e',
      },
    });
    // Zelfde record nogmaals melden levert dankzij de idempotency-key geen tweede webhook op.
    expect(options).toEqual({ idempotencyKey: 'fuel_0b4c8f2e' });
    expect(delivery).toEqual({
      messageId: 'msg_123',
      eventType: 'fuel.created',
      eventId: 'fuel_0b4c8f2e',
    });
  });

  test('een Svix-fout bubbelt door zodat de Edge Function 502 kan teruggeven', async () => {
    mockMessageCreate.mockRejectedValue(new Error('svix down'));
    await expect(sendWebhook(createSvixClient('sk_test_123'), fuelMessage)).rejects.toThrow(
      'svix down',
    );
  });

  test('lege appId of eventId wordt niet verstuurd', async () => {
    const client = createSvixClient('sk_test_123');
    await expect(sendWebhook(client, { ...fuelMessage, appId: ' ' })).rejects.toThrow(/appId/);
    await expect(sendWebhook(client, { ...fuelMessage, eventId: '' })).rejects.toThrow(/eventId/);
    expect(mockMessageCreate).not.toHaveBeenCalled();
  });
});

describe('webhookRequestSchema', () => {
  test('accepteert een key-event met record-id en payload', () => {
    const parsed = webhookRequestSchema.safeParse({
      eventType: 'maintenance.created',
      recordId: '0b4c8f2e',
      payload: { scooter_id: 'scooter-1' },
    });
    expect(parsed.success).toBe(true);
  });

  test('weigert een onbekend event, een lege record-id en een niet-object payload', () => {
    expect(
      webhookRequestSchema.safeParse({ eventType: 'scooter.deleted', recordId: 'x', payload: {} })
        .success,
    ).toBe(false);
    expect(
      webhookRequestSchema.safeParse({ eventType: 'fuel.created', recordId: '  ', payload: {} })
        .success,
    ).toBe(false);
    expect(
      webhookRequestSchema.safeParse({ eventType: 'fuel.created', recordId: 'x', payload: 'y' })
        .success,
    ).toBe(false);
  });
});