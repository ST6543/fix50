/**
 * Tests voor de daglimiet op de AI-scan-endpoints (scan-invoice,
 * scan-odometer, plug-photo). Zelfde klep en toon als in diagnose-chat:
 * per gebruiker per dag een maximum, met een nette 429-melding.
 */
import {
  DEFAULT_SCAN_DAILY_LIMIT,
  consumeDailyQuota,
  dailyLimitMessage,
  parseDailyLimit,
} from '../supabase/functions/_shared/usageLimit';

describe('parseDailyLimit — limiet uit de omgeving', () => {
  test('leest een geldige waarde', () => {
    expect(parseDailyLimit('12', 20)).toBe(12);
  });

  test('valt terug op de standaard bij ontbrekende of onbruikbare waarden', () => {
    for (const raw of [undefined, '', '   ', 'abc', '0', '-5', 'NaN', 'Infinity']) {
      expect(parseDailyLimit(raw, 20)).toBe(20);
    }
  });

  test('gebruikt zonder opgave de standaardlimiet', () => {
    expect(parseDailyLimit(undefined)).toBe(DEFAULT_SCAN_DAILY_LIMIT);
  });

  test('rondt een decimaal naar beneden af', () => {
    expect(parseDailyLimit('7.9', 20)).toBe(7);
  });
});

describe('dailyLimitMessage — foutmelding-stijl', () => {
  test('noemt de functie en verwijst naar morgen', () => {
    const msg = dailyLimitMessage('factuur scannen');
    expect(msg).toContain('factuur scannen');
    expect(msg).toContain('Dagelijkse limiet');
    expect(msg).toContain('Probeer het morgen weer.');
  });
});

describe('consumeDailyQuota', () => {
  function fakeAdmin(result: { data: unknown; error: unknown } | Error) {
    const calls: { fn: string; params: Record<string, string | number> }[] = [];
    const admin = {
      rpc: (fn: string, params: Record<string, string | number>) => {
        calls.push({ fn, params });
        if (result instanceof Error) return Promise.reject(result);
        return Promise.resolve(result);
      },
    };
    return { admin, calls };
  }

  let errorSpy: jest.SpyInstance;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    errorSpy.mockRestore();
  });

  test('stuurt gebruiker, functie en limiet naar de teller-RPC', async () => {
    const { admin, calls } = fakeAdmin({ data: true, error: null });
    const ok = await consumeDailyQuota(admin, { userId: 'u-1', feature: 'scan-invoice', limit: 20 });
    expect(ok).toBe(true);
    expect(calls).toEqual([
      {
        fn: 'consume_ai_daily_quota',
        params: { p_user_id: 'u-1', p_feature: 'scan-invoice', p_limit: 20 },
      },
    ]);
  });

  test('geeft false als de limiet bereikt is', async () => {
    const { admin } = fakeAdmin({ data: false, error: null });
    const ok = await consumeDailyQuota(admin, { userId: 'u-1', feature: 'plug-photo', limit: 20 });
    expect(ok).toBe(false);
  });

  test('laat de call door als de teller een fout teruggeeft', async () => {
    const { admin } = fakeAdmin({ data: null, error: { message: 'db down' } });
    const ok = await consumeDailyQuota(admin, { userId: 'u-1', feature: 'scan-odometer', limit: 20 });
    expect(ok).toBe(true);
    expect(errorSpy).toHaveBeenCalled();
  });

  test('laat de call door als de teller gooit', async () => {
    const { admin } = fakeAdmin(new Error('netwerk'));
    const ok = await consumeDailyQuota(admin, { userId: 'u-1', feature: 'scan-odometer', limit: 20 });
    expect(ok).toBe(true);
    expect(errorSpy).toHaveBeenCalled();
  });
});
